import "server-only";
import { Prisma, type SupportChannel, type SupportDirection, type SupportSenderType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scheduleSummary } from "@/lib/support/summary";
import { windowExpiry } from "@/lib/support/window";

export type SupportAttachment = {
  kind: "image" | "audio" | "video" | "file" | "sticker" | "location" | "other";
  /** WhatsApp media id (fetched on demand through the media proxy). */
  mediaId?: string;
  /** Messenger/Instagram CDN URL (expires; fetched on demand). */
  url?: string;
  mime?: string;
  name?: string;
};

export type IngestInput = {
  organizationId: string;
  socialAccountId: string;
  channel: SupportChannel;
  externalThreadId: string;
  graphConversationId?: string | null;
  igAccountId?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  message: {
    externalId?: string | null;
    direction: SupportDirection;
    senderType: SupportSenderType;
    senderUserId?: string | null;
    type: string;
    body?: string | null;
    attachments?: SupportAttachment[] | null;
    replyToExternalId?: string | null;
    status?: string | null;
    timestamp: Date;
  };
  /** History/backfill: do not count as unread. */
  markRead?: boolean;
  /** A human replied outside this app (phone app / Business Suite): pause AI for this conversation. */
  pauseAi?: boolean;
};

export type IngestResult = { conversationId: string; messageId: string | null; created: boolean; conversationCreated: boolean };

export function previewOf(type: string, body?: string | null): string {
  const text = (body ?? "").replace(/\s+/g, " ").trim();
  return (text || "[" + type + "]").slice(0, 250);
}

/**
 * Stores one message in the unified Support tables. Idempotent on `externalId`
 * (Meta retries the same webhook), so it is safe to call from webhooks, imports and send routes.
 */
export async function ingestMessage(input: IngestInput): Promise<IngestResult> {
  const { message } = input;
  const existingMessage = message.externalId
    ? await prisma.supportMessage.findUnique({ where: { externalId: message.externalId }, select: { id: true, conversationId: true } })
    : null;
  if (existingMessage) return { conversationId: existingMessage.conversationId, messageId: existingMessage.id, created: false, conversationCreated: false };

  const key = { socialAccountId: input.socialAccountId, channel: input.channel, externalThreadId: input.externalThreadId };
  let conversation = await prisma.supportConversation.findUnique({ where: { socialAccountId_channel_externalThreadId: key } });
  let conversationCreated = false;
  if (!conversation) {
    try {
      conversation = await prisma.supportConversation.create({
        data: {
          ...key,
          organizationId: input.organizationId,
          graphConversationId: input.graphConversationId ?? null,
          igAccountId: input.igAccountId ?? null,
          contactName: input.contactName ?? null,
          contactPhone: input.contactPhone ?? null,
        },
      });
      conversationCreated = true;
    } catch (e) {
      // Two webhooks for a new customer can race; the loser re-reads.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      conversation = await prisma.supportConversation.findUniqueOrThrow({ where: { socialAccountId_channel_externalThreadId: key } });
    }
  }

  let created;
  try {
    created = await prisma.supportMessage.create({
      data: {
        organizationId: input.organizationId,
        conversationId: conversation.id,
        externalId: message.externalId ?? null,
        direction: message.direction,
        senderType: message.senderType,
        senderUserId: message.senderUserId ?? null,
        type: message.type,
        body: message.body ?? null,
        attachments: message.attachments?.length ? (message.attachments as Prisma.InputJsonValue) : Prisma.DbNull,
        replyToExternalId: message.replyToExternalId ?? null,
        status: message.status ?? null,
        timestamp: message.timestamp,
      },
      select: { id: true },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { conversationId: conversation.id, messageId: null, created: false, conversationCreated };
    }
    throw e;
  }

  const data: Prisma.SupportConversationUpdateInput = {};
  const isLatest = !conversation.lastMessageAt || message.timestamp >= conversation.lastMessageAt;
  if (isLatest) {
    data.lastMessageAt = message.timestamp;
    data.lastMessagePreview = previewOf(message.type, message.body);
    data.lastMessageDirection = message.direction;
  }
  if (message.direction === "IN") {
    if (!conversation.lastInboundAt || message.timestamp > conversation.lastInboundAt) {
      data.lastInboundAt = message.timestamp;
      data.windowExpiresAt = windowExpiry(message.timestamp);
    }
    if (!input.markRead) data.unreadCount = { increment: 1 };
    // A new customer message re-opens a resolved conversation.
    if (!input.markRead && conversation.status === "RESOLVED") data.status = "OPEN";
  } else if (!conversation.lastOutboundAt || message.timestamp > conversation.lastOutboundAt) {
    data.lastOutboundAt = message.timestamp;
  }
  if (!conversation.contactName && input.contactName) data.contactName = input.contactName;
  if (!conversation.contactPhone && input.contactPhone) data.contactPhone = input.contactPhone;
  if (!conversation.graphConversationId && input.graphConversationId) data.graphConversationId = input.graphConversationId;
  if (input.pauseAi && !input.markRead) {
    data.aiPausedReason = "HUMAN_TAKEOVER";
    data.aiPausedAt = new Date();
  }
  if (Object.keys(data).length) await prisma.supportConversation.update({ where: { id: conversation.id }, data });
  // Phase 4: live messages (not history imports) refresh the chat summary once the chat is quiet.
  if (!input.markRead && Date.now() - message.timestamp.getTime() < 3_600_000) {
    await scheduleSummary(conversation.id, input.organizationId).catch((e) => console.warn("[support] summary schedule failed", e instanceof Error ? e.message : e));
  }

  return { conversationId: conversation.id, messageId: created.id, created: true, conversationCreated };
}

/** Updates the delivery status of an outbound message (WhatsApp statuses, Messenger deliveries). */
export async function updateMessageStatus(externalId: string, status: string) {
  await prisma.supportMessage.updateMany({ where: { externalId }, data: { status } });
}
