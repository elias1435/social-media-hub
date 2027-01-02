import "server-only";
import type { SupportConversation, SupportSenderType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { activeModules, offChannels } from "@/lib/modules/server";
import { decryptToken } from "@/lib/meta-connection";
import { sendMedia, sendMediaLink, sendTemplate, sendText, uploadMedia, type WaMediaKind } from "@/lib/whatsapp";
import { sendMetaAttachment, sendMetaMediaUrl, sendMetaText } from "@/lib/support/channels/meta";
import { ingestMessage, type SupportAttachment } from "@/lib/support/ingest";
import { isWindowOpen } from "@/lib/support/window";

export type OutboundPayload =
  | { kind: "text"; text: string }
  | { kind: "file"; file: Blob; filename: string; caption?: string }
  | { kind: "template"; name: string; language: string; params: string[]; preview: string }
  | { kind: "image_url"; url: string }
  | { kind: "video_url"; url: string };

export class SendError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

function attachmentKind(mime: string): "image" | "audio" | "video" | "file" {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  return "file";
}

/**
 * Sends a message from the Support inbox (staff now, AI in Phase 2) on the conversation's channel,
 * enforces the 24h window, and stores it in the unified tables (plus WhatsAppMessage for the legacy inbox).
 */
export async function sendOnConversation(
  conversation: SupportConversation,
  payload: OutboundPayload,
  sender: { type: SupportSenderType; userId?: string | null; ai?: { provider: string; model: string } },
) {
  if (offChannels(await activeModules(conversation.organizationId)).includes(conversation.channel)) throw new SendError("This channel is switched off for your company.", 403, "MODULE_OFF");
  const account = await prisma.socialAccount.findFirst({
    where: { id: conversation.socialAccountId, organizationId: conversation.organizationId, status: "CONNECTED" },
  });
  if (!account?.accessTokenCiphertext) throw new SendError("This page or number is not connected.", 404);
  const token = decryptToken(account.accessTokenCiphertext);

  const windowOpen = isWindowOpen(conversation.lastInboundAt);
  if (payload.kind === "template") {
    if (conversation.channel !== "WHATSAPP") throw new SendError("Templates are only available on WhatsApp.", 400);
  } else if (!windowOpen) {
    throw new SendError(
      conversation.channel === "WHATSAPP"
        ? "The 24-hour window is closed. Send an approved template instead."
        : "The 24-hour window is closed. The customer has to message first.",
      409,
      "WINDOW_CLOSED",
    );
  }

  let externalId: string | undefined;
  let type = "text";
  let body: string | null = null;
  let attachments: SupportAttachment[] | null = null;

  if (conversation.channel === "WHATSAPP") {
    const to = conversation.externalThreadId;
    if (payload.kind === "text") {
      body = payload.text;
      externalId = (await sendText(account.externalAccountId, token, to, payload.text)).messages?.[0]?.id;
    } else if (payload.kind === "template") {
      type = "template";
      body = payload.preview;
      externalId = (await sendTemplate(account.externalAccountId, token, to, payload.name, payload.language, payload.params)).messages?.[0]?.id;
    } else if (payload.kind === "image_url" || payload.kind === "video_url") {
      const kind = payload.kind === "video_url" ? "video" : "image";
      type = kind;
      externalId = (await sendMediaLink(account.externalAccountId, token, to, kind, payload.url)).messages?.[0]?.id;
      attachments = [{ kind, url: payload.url }];
    } else {
      const k = attachmentKind(payload.file.type);
      const waKind: WaMediaKind = k === "file" ? "document" : k;
      const mediaId = await uploadMedia(account.externalAccountId, token, payload.file, payload.filename);
      externalId = (await sendMedia(account.externalAccountId, token, to, waKind, mediaId, { caption: payload.caption, filename: payload.filename })).messages?.[0]?.id;
      type = waKind;
      body = payload.caption || null;
      attachments = [{ kind: k, mediaId, mime: payload.file.type, name: payload.filename }];
    }
    if (externalId) {
      // Keep the legacy WhatsApp inbox in sync (dual-write, spec D1).
      await prisma.whatsAppMessage
        .create({
          data: {
            organizationId: conversation.organizationId,
            socialAccountId: account.id,
            waMessageId: externalId,
            contactWaId: to,
            contactName: conversation.contactName,
            direction: "OUTBOUND",
            type,
            body: body ?? (attachments ? "[" + type + "]" : null),
            status: "sent",
            sentByUserId: sender.userId ?? null,
            timestamp: new Date(),
          },
        })
        .catch(() => null);
    }
  } else if (conversation.channel === "FACEBOOK" || conversation.channel === "INSTAGRAM") {
    const recipient = conversation.externalThreadId;
    if (payload.kind === "text") {
      body = payload.text;
      externalId = await sendMetaText(account.externalAccountId, token, recipient, payload.text);
    } else if (payload.kind === "file") {
      const k = attachmentKind(payload.file.type);
      externalId = await sendMetaAttachment(account.externalAccountId, token, recipient, k, payload.file, payload.filename);
      type = k;
      attachments = [{ kind: k, mime: payload.file.type, name: payload.filename }];
      if (payload.caption) {
        const captionId = await sendMetaText(account.externalAccountId, token, recipient, payload.caption);
        await store(conversation, captionId, "text", payload.caption, null, sender);
      }
    } else if (payload.kind === "image_url" || payload.kind === "video_url") {
      const kind = payload.kind === "video_url" ? "video" : "image";
      externalId = await sendMetaMediaUrl(account.externalAccountId, token, recipient, kind, payload.url);
      type = kind;
      attachments = [{ kind, url: payload.url }];
    }
  } else {
    throw new SendError("This channel is not available yet.", 400);
  }

  if (!externalId) throw new SendError("Meta accepted the request but returned no message id. Check the conversation before retrying.", 502);
  return store(conversation, externalId, type, body, attachments, sender);
}

async function store(
  conversation: SupportConversation,
  externalId: string,
  type: string,
  body: string | null,
  attachments: SupportAttachment[] | null,
  sender: { type: SupportSenderType; userId?: string | null; ai?: { provider: string; model: string } },
) {
  const result = await ingestMessage({
    organizationId: conversation.organizationId,
    socialAccountId: conversation.socialAccountId,
    channel: conversation.channel,
    externalThreadId: conversation.externalThreadId,
    message: {
      externalId,
      direction: "OUT",
      senderType: sender.type,
      senderUserId: sender.userId ?? null,
      type,
      body,
      attachments,
      status: "sent",
      timestamp: new Date(),
    },
  });
  if (sender.ai && result.messageId) {
    // Visible to system admins in the inbox tooltip (brief §4.2a).
    await prisma.supportMessage.update({ where: { id: result.messageId }, data: { aiProvider: sender.ai.provider.slice(0, 190), aiModel: sender.ai.model.slice(0, 190) } }).catch(() => null);
  }
  return { externalId, messageId: result.messageId };
}
