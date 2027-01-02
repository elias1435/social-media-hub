import "server-only";
import { after } from "next/server";
import type { SupportDirection, SupportSenderType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";
import { fetchMetaProfile } from "@/lib/support/channels/meta";
import { ingestMessage, updateMessageStatus, type SupportAttachment } from "@/lib/support/ingest";
import { scheduleAiReply } from "@/lib/support/ai-reply";

/* eslint-disable @typescript-eslint/no-explicit-any -- Meta webhook payloads are untyped JSON; every field is checked before use. */

// ---------------------------------------------------------------- WhatsApp

const WA_MEDIA_TYPES = ["image", "audio", "video", "document", "sticker"] as const;

function waAttachments(m: any): SupportAttachment[] | null {
  for (const t of WA_MEDIA_TYPES) {
    const media = m?.[t];
    if (media?.id) {
      return [{ kind: t === "document" ? "file" : t, mediaId: String(media.id), mime: media.mime_type, name: media.filename }];
    }
  }
  if (m?.location) return [{ kind: "location", name: [m.location.name, m.location.address, `${m.location.latitude},${m.location.longitude}`].filter(Boolean).join(" · ") }];
  return null;
}

/** Dual-write of one WhatsApp webhook message into the Support tables (spec D1). */
export async function ingestWhatsApp(
  acc: { id: string; organizationId: string },
  m: any,
  direction: "INBOUND" | "OUTBOUND" | "ECHO",
  contactWaId: string,
  contactName: string | null | undefined,
  body: string | null,
  markRead: boolean,
) {
  const map: Record<typeof direction, { d: SupportDirection; s: SupportSenderType }> = {
    INBOUND: { d: "IN", s: "CUSTOMER" },
    OUTBOUND: { d: "OUT", s: "STAFF" },
    ECHO: { d: "ECHO", s: "PHONE" },
  };
  const r = await ingestMessage({
    organizationId: acc.organizationId,
    socialAccountId: acc.id,
    channel: "WHATSAPP",
    externalThreadId: contactWaId,
    contactName: contactName ?? null,
    contactPhone: "+" + contactWaId,
    markRead,
    // Staff replied from the WhatsApp Business phone app: a human took over (live echoes only, not history).
    pauseAi: direction === "ECHO",
    message: {
      externalId: m.id,
      direction: map[direction].d,
      senderType: map[direction].s,
      type: m.type ?? "unknown",
      body,
      attachments: waAttachments(m),
      replyToExternalId: m.context?.id ?? null,
      timestamp: new Date(Number(m.timestamp ?? Math.floor(Date.now() / 1000)) * 1000),
    },
  });
  // Phase 2: a live customer message may get an AI reply after the merge wait.
  if (direction === "INBOUND" && !markRead && r.created) {
    await scheduleAiReply(r.conversationId).catch((e) => console.error("[ai] schedule failed", e instanceof Error ? e.message : e));
  }
}

export async function updateWhatsAppStatus(id: string, status: string) {
  await updateMessageStatus(id, status);
}

// ---------------------------------------------------------- Messenger / IG

function metaAttachments(message: any): SupportAttachment[] | null {
  const list = Array.isArray(message?.attachments) ? message.attachments : [];
  const out: SupportAttachment[] = list.map((a: any) => {
    const t = String(a?.type ?? "other");
    const kind: SupportAttachment["kind"] = t === "image" || t === "audio" || t === "video" ? t : t === "file" ? "file" : t === "location" ? "location" : "other";
    return { kind: message?.sticker_id ? "sticker" : kind, url: typeof a?.payload?.url === "string" ? a.payload.url : undefined, name: a?.payload?.title };
  });
  return out.length ? out : null;
}

function ignoredEchoApps(): Set<string> {
  return new Set((process.env.SUPPORT_IGNORED_ECHO_APP_IDS || "").split(",").map((s) => s.trim()).filter(Boolean));
}

/**
 * Handles `object: "page"` (Messenger) and `object: "instagram"` webhook entries.
 * Customer messages are stored immediately; echoes are processed a few seconds later (after the response)
 * so that replies sent by this app are already stored and are not mistaken for a human takeover.
 */
export async function handleMessagingEntry(object: "page" | "instagram", entry: any) {
  const channel = object === "page" ? "FACEBOOK" : "INSTAGRAM";
  const ownerId = String(entry?.id ?? "");
  if (!ownerId) return;
  const found =
    channel === "FACEBOOK"
      ? await prisma.socialAccount.findMany({ where: { platform: "FACEBOOK", externalAccountId: ownerId }, select: { id: true, organizationId: true, externalAccountId: true, accessTokenCiphertext: true, status: true } })
      : await prisma.socialAccount.findMany({ where: { platform: "FACEBOOK", metadata: { path: "$.instagramId", equals: ownerId } }, select: { id: true, organizationId: true, externalAccountId: true, accessTokenCiphertext: true, status: true } });
  // A Page that moved to another company must not keep feeding the old one.
  const connected = found.filter((a) => a.status === "CONNECTED");
  const accounts = connected.length ? connected : found;
  if (!accounts.length) {
    console.info("[webhook] " + object + " event for unknown account " + ownerId);
    return;
  }

  for (const ev of entry?.messaging ?? []) {
    const message = ev?.message;
    const sender = String(ev?.sender?.id ?? "");
    const recipient = String(ev?.recipient?.id ?? "");

    if (ev?.delivery?.mids) {
      for (const mid of ev.delivery.mids) await updateMessageStatus(String(mid), "delivered");
      continue;
    }
    if (ev?.read?.watermark || ev?.read?.mid) {
      const customer = sender;
      const watermark = ev.read.watermark ? new Date(Number(ev.read.watermark)) : new Date();
      for (const acc of accounts) {
        const conv = await prisma.supportConversation.findUnique({
          where: { socialAccountId_channel_externalThreadId: { socialAccountId: acc.id, channel, externalThreadId: customer } },
          select: { id: true },
        });
        if (conv) await prisma.supportMessage.updateMany({ where: { conversationId: conv.id, direction: { not: "IN" }, timestamp: { lte: watermark } }, data: { status: "read" } });
      }
      continue;
    }
    if (!message?.mid) continue; // postbacks, reactions etc. are not stored in Phase 1

    const isEcho = Boolean(message.is_echo);
    const customer = isEcho ? recipient : sender;
    const timestamp = new Date(Number(ev.timestamp ?? Date.now()));
    const body = typeof message.text === "string" ? message.text : null;
    const attachments = metaAttachments(message);
    const type = body && !attachments ? "text" : attachments?.[0]?.kind ?? "unsupported";

    for (const acc of accounts) {
      const base = {
        organizationId: acc.organizationId,
        socialAccountId: acc.id,
        channel,
        externalThreadId: customer,
        igAccountId: channel === "INSTAGRAM" ? ownerId : null,
      } as const;

      if (!isEcho) {
        const r = await ingestMessage({
          ...base,
          message: { externalId: String(message.mid), direction: "IN", senderType: "CUSTOMER", type, body, attachments, replyToExternalId: message.reply_to?.mid ?? null, timestamp },
        });
        if (r.created) await scheduleAiReply(r.conversationId).catch((e) => console.error("[ai] schedule failed", e instanceof Error ? e.message : e));
        if (r.conversationCreated && acc.accessTokenCiphertext) {
          const token = acc.accessTokenCiphertext;
          after(async () => {
            const profile = await fetchMetaProfile(customer, decryptToken(token), channel);
            if (profile) await prisma.supportConversation.update({ where: { id: r.conversationId }, data: { contactName: profile.name ?? undefined, contactAvatarUrl: profile.avatarUrl } }).catch(() => null);
          });
        }
        continue;
      }

      const appId = message.app_id != null ? String(message.app_id) : null;
      after(async () => {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        const ours = (appId && appId === process.env.META_APP_ID) || (await prisma.supportMessage.findUnique({ where: { externalId: String(message.mid) }, select: { id: true } }));
        if (ours) {
          // Our own send (staff/AI). Fill in attachment URLs Meta only reveals in the echo.
          if (attachments?.some((a) => a.url)) {
            await prisma.supportMessage.updateMany({ where: { externalId: String(message.mid) }, data: { attachments } }).catch(() => null);
          }
          return;
        }
        const automated = appId !== null && ignoredEchoApps().has(appId);
        await ingestMessage({
          ...base,
          pauseAi: !automated,
          message: { externalId: String(message.mid), direction: "ECHO", senderType: automated ? "SYSTEM" : "PHONE", type, body, attachments, timestamp },
        });
      });
    }
  }
}
