import "server-only";
import type { Prisma } from "@prisma/client";

export const conversationListInclude = {
  socialAccount: { select: { id: true, name: true, platform: true } },
  assignedTo: { select: { id: true, name: true, email: true } },
  tags: { select: { tag: { select: { id: true, name: true, color: true } } } },
} satisfies Prisma.SupportConversationInclude;

type ListRow = Prisma.SupportConversationGetPayload<{ include: typeof conversationListInclude }>;

export function serializeConversation(c: ListRow) {
  return {
    id: c.id,
    channel: c.channel,
    accountId: c.socialAccountId,
    accountName: c.socialAccount.name,
    contactName: c.contactName,
    contactPhone: c.contactPhone,
    contactAvatarUrl: c.contactAvatarUrl,
    externalThreadId: c.externalThreadId,
    status: c.status,
    unreadCount: c.unreadCount,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    lastMessagePreview: c.lastMessagePreview,
    lastMessageDirection: c.lastMessageDirection,
    lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
    windowExpiresAt: c.windowExpiresAt?.toISOString() ?? null,
    aiEnabled: c.aiEnabled,
    aiPausedReason: c.aiPausedReason,
    assignedTo: c.assignedTo ? { id: c.assignedTo.id, name: c.assignedTo.name || c.assignedTo.email } : null,
    tags: c.tags.map((t) => t.tag),
  };
}

export type ConversationDTO = ReturnType<typeof serializeConversation>;

export const messageSelect = {
  id: true,
  direction: true,
  senderType: true,
  type: true,
  body: true,
  attachments: true,
  replyToId: true,
  replyToExternalId: true,
  externalId: true,
  status: true,
  error: true,
  aiProvider: true,
  aiModel: true,
  timestamp: true,
  sender: { select: { name: true, email: true } },
} satisfies Prisma.SupportMessageSelect;

type MessageRow = Prisma.SupportMessageGetPayload<{ select: typeof messageSelect }>;

export function serializeMessage(m: MessageRow, showAiDebug: boolean) {
  const attachments = Array.isArray(m.attachments) ? (m.attachments as Array<{ kind?: string; mime?: string; name?: string }>) : [];
  return {
    id: m.id,
    direction: m.direction,
    senderType: m.senderType,
    senderName: m.sender ? m.sender.name || m.sender.email : null,
    type: m.type,
    body: m.body,
    // Never expose raw Meta media ids/URLs to the browser: media goes through the auth-checked proxy.
    attachments: attachments.map((a, i) => ({ index: i, kind: a.kind ?? "other", mime: a.mime ?? null, name: a.name ?? null })),
    replyToExternalId: m.replyToExternalId,
    externalId: m.externalId,
    status: m.status,
    error: m.error,
    ai: showAiDebug && (m.aiProvider || m.aiModel) ? { provider: m.aiProvider, model: m.aiModel } : null,
    timestamp: m.timestamp.toISOString(),
  };
}

export type MessageDTO = ReturnType<typeof serializeMessage>;
