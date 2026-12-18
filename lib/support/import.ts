import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";
import { linkedInstagram, listRecentConversations, subscribePage, type GraphConversation } from "@/lib/support/channels/meta";
import { ingestMessage, type SupportAttachment } from "@/lib/support/ingest";

export type ImportResult = { conversations: number; messages: number; notesCopied: number };

/** Copies existing WhatsAppMessage rows into the Support tables (idempotent on wamid). */
export async function backfillWhatsApp(organizationId: string, socialAccountId: string): Promise<ImportResult> {
  const result: ImportResult = { conversations: 0, messages: 0, notesCopied: 0 };
  const threads = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const batch = await prisma.whatsAppMessage.findMany({
      where: { organizationId, socialAccountId },
      orderBy: { id: "asc" },
      take: 500,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!batch.length) break;
    for (const m of batch) {
      const r = await ingestMessage({
        organizationId,
        socialAccountId,
        channel: "WHATSAPP",
        externalThreadId: m.contactWaId,
        contactName: m.contactName,
        contactPhone: "+" + m.contactWaId,
        markRead: m.direction !== "INBOUND" || m.readAt !== null,
        message: {
          externalId: m.waMessageId,
          direction: m.direction === "INBOUND" ? "IN" : m.direction === "ECHO" ? "ECHO" : "OUT",
          senderType: m.direction === "INBOUND" ? "CUSTOMER" : m.direction === "ECHO" ? "PHONE" : "STAFF",
          senderUserId: m.sentByUserId,
          type: m.type,
          body: m.body,
          status: m.status,
          timestamp: m.timestamp,
        },
      });
      threads.add(r.conversationId);
      if (r.created) result.messages++;
    }
    cursor = batch[batch.length - 1].id;
  }
  result.conversations = threads.size;
  return result;
}

function graphAttachments(m: NonNullable<NonNullable<GraphConversation["messages"]>["data"]>[number]): SupportAttachment[] | null {
  const list = m.attachments?.data ?? [];
  const out = list.map<SupportAttachment>((a) => {
    const mime = a.mime_type || "";
    const url = a.image_data?.url || a.video_data?.url || a.file_url;
    const kind: SupportAttachment["kind"] = mime.startsWith("image/") || a.image_data ? "image" : mime.startsWith("video/") || a.video_data ? "video" : mime.startsWith("audio/") ? "audio" : "file";
    return { kind, url, mime: a.mime_type, name: a.name };
  });
  return out.length ? out : null;
}

/**
 * Imports recent Messenger or Instagram conversations from the Graph API as read history (never triggers AI),
 * subscribes the Page to messaging webhooks, and copies legacy MessengerThread/MessengerNote data (spec D2).
 */
export async function importMetaConversations(organizationId: string, socialAccountId: string, channel: "FACEBOOK" | "INSTAGRAM", actorUserId: string): Promise<ImportResult> {
  const account = await prisma.socialAccount.findFirst({ where: { id: socialAccountId, organizationId, platform: "FACEBOOK", status: "CONNECTED" } });
  if (!account?.accessTokenCiphertext) throw new Error("Facebook Page is not connected");
  const token = decryptToken(account.accessTokenCiphertext);
  const pageId = account.externalAccountId;
  const ig = channel === "INSTAGRAM" ? await linkedInstagram(pageId, token) : null;
  if (channel === "INSTAGRAM" && !ig) throw new Error("No Instagram professional account is linked to this Page");
  const ownId = channel === "INSTAGRAM" ? ig!.id : pageId;

  const result: ImportResult = { conversations: 0, messages: 0, notesCopied: 0 };
  const conversations = await listRecentConversations(pageId, token, channel === "INSTAGRAM" ? "instagram" : "messenger");
  for (const c of conversations) {
    const customer = c.participants?.data?.find((p) => p.id && p.id !== ownId && p.id !== pageId);
    if (!customer?.id) continue;
    const name = customer.name || (customer.username ? "@" + customer.username : null);
    let conversationId: string | null = null;
    for (const m of c.messages?.data ?? []) {
      if (!m.id) continue;
      const fromCustomer = m.from?.id === customer.id;
      const attachments = graphAttachments(m);
      const r = await ingestMessage({
        organizationId,
        socialAccountId,
        channel,
        externalThreadId: customer.id,
        graphConversationId: c.id,
        igAccountId: ig?.id ?? null,
        contactName: name,
        markRead: true,
        message: {
          externalId: m.id,
          direction: fromCustomer ? "IN" : "ECHO",
          senderType: fromCustomer ? "CUSTOMER" : "PHONE",
          type: m.message ? "text" : attachments?.[0]?.kind ?? "unsupported",
          body: m.message || null,
          attachments,
          timestamp: m.created_time ? new Date(m.created_time) : new Date(),
        },
      });
      conversationId = r.conversationId;
      if (r.created) result.messages++;
    }
    if (!conversationId) continue;
    result.conversations++;
    if (channel === "FACEBOOK") result.notesCopied += await copyLegacyThread(organizationId, socialAccountId, c.id, conversationId);
  }
  await prisma.activityLog
    .create({ data: { organizationId, actorUserId, action: "SUPPORT_CONVERSATIONS_IMPORTED", entityType: "SocialAccount", entityId: socialAccountId, details: { channel, ...result } } })
    .catch(() => null);
  return result;
}

/** Copies assignment, state, labels (→ tags), lead stage (→ tag) and notes from the legacy Messenger tables once. */
async function copyLegacyThread(organizationId: string, socialAccountId: string, graphConversationId: string, conversationId: string): Promise<number> {
  const legacy = await prisma.messengerThread.findUnique({
    where: { organizationId_socialAccountId_conversationId: { organizationId, socialAccountId, conversationId: graphConversationId } },
    include: { notes: true },
  });
  if (!legacy) return 0;
  const conv = await prisma.supportConversation.findUnique({ where: { id: conversationId }, select: { assignedToId: true, _count: { select: { notes: true } } } });
  if (!conv) return 0;
  await prisma.supportConversation.update({
    where: { id: conversationId },
    data: {
      ...(conv.assignedToId ? {} : { assignedToId: legacy.assignedToId }),
      ...(legacy.state === "DONE" ? { status: "RESOLVED" as const } : {}),
    },
  });
  const labels = Array.isArray(legacy.labels) ? legacy.labels.filter((l): l is string => typeof l === "string") : [];
  if (legacy.leadStatus && legacy.leadStatus !== "NEW") labels.push("Lead: " + legacy.leadStatus.toLowerCase());
  for (const label of labels.slice(0, 12)) {
    const name = label.trim().slice(0, 40);
    if (!name) continue;
    const tag = await prisma.supportTag.upsert({ where: { organizationId_name: { organizationId, name } }, create: { organizationId, name }, update: {} });
    await prisma.supportConversationTag.upsert({ where: { conversationId_tagId: { conversationId, tagId: tag.id } }, create: { conversationId, tagId: tag.id }, update: {} });
  }
  if (conv._count.notes > 0 || !legacy.notes.length) return 0;
  await prisma.supportNote.createMany({
    data: legacy.notes.map((n) => ({ organizationId, conversationId, authorId: n.authorId, text: n.text, createdAt: n.createdAt })),
  });
  return legacy.notes.length;
}

/**
 * Subscribes a Page to the messaging webhooks and records its linked Instagram account
 * in SocialAccount.metadata.instagramId (used to route Instagram webhooks).
 */
export async function enableLiveInbox(organizationId: string, socialAccountId: string) {
  const account = await prisma.socialAccount.findFirst({ where: { id: socialAccountId, organizationId, platform: "FACEBOOK", status: "CONNECTED" } });
  if (!account?.accessTokenCiphertext) throw new Error("Facebook Page is not connected");
  const token = decryptToken(account.accessTokenCiphertext);
  await subscribePage(account.externalAccountId, token);
  const ig = await linkedInstagram(account.externalAccountId, token).catch(() => null);
  const metadata = { ...((account.metadata as Record<string, unknown> | null) ?? {}), instagramId: ig?.id ?? null, instagramUsername: ig?.username ?? null, inboxSubscribedAt: new Date().toISOString() };
  await prisma.socialAccount.update({ where: { id: account.id }, data: { metadata: metadata as Prisma.InputJsonValue } });
  return { instagramId: ig?.id ?? null, instagramUsername: ig?.username ?? null };
}
