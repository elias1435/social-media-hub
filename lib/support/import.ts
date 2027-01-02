import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";
import { linkedInstagram, listConversationsPage, subscribePage, type GraphConversation } from "@/lib/support/channels/meta";
import { ingestMessage, type SupportAttachment } from "@/lib/support/ingest";

export type ImportResult = { conversations: number; messages: number; notesCopied: number; skipped: number };
/** One chunk of an import. `cursor` is null when the import is finished; the browser calls again with it otherwise. */
export type ImportChunk = { result: ImportResult; cursor: string | null; scanned: number };

// Each request stops after this long so the hosting proxy never times out; the browser continues with the cursor.
const CHUNK_MS = 20_000;
// Messenger/Instagram import stops after this many conversations (most recent first).
const MAX_META_CONVERSATIONS = 200;

/** Copies existing WhatsAppMessage rows into the Support tables (idempotent on wamid), one time-boxed chunk per call. */
export async function backfillWhatsApp(organizationId: string, socialAccountId: string, cursor: string | null = null): Promise<ImportChunk> {
  const started = Date.now();
  const result: ImportResult = { conversations: 0, messages: 0, notesCopied: 0, skipped: 0 };
  const threads = new Set<string>();
  let scanned = 0;
  let last = cursor;
  for (;;) {
    const batch = await prisma.whatsAppMessage.findMany({
      where: { organizationId, socialAccountId },
      orderBy: { id: "asc" },
      take: 200,
      ...(last ? { cursor: { id: last }, skip: 1 } : {}),
    });
    if (!batch.length) {
      last = null;
      break;
    }
    for (const m of batch) {
      scanned++;
      try {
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
      } catch (e) {
        result.skipped++;
        console.error("[support-import] WhatsApp message skipped", m.id, e instanceof Error ? e.message : e);
      }
      last = m.id;
      if (Date.now() - started > CHUNK_MS) break;
    }
    if (Date.now() - started > CHUNK_MS) break;
    if (batch.length < 200) {
      last = null;
      break;
    }
  }
  result.conversations = threads.size;
  return { result, cursor: last, scanned };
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

type MetaCursor = { after: string | null; seen: number };

function readMetaCursor(raw: string | null): MetaCursor {
  if (!raw) return { after: null, seen: 0 };
  try {
    const c = JSON.parse(raw) as Partial<MetaCursor>;
    return { after: typeof c.after === "string" ? c.after : null, seen: Number.isFinite(c.seen) ? Number(c.seen) : 0 };
  } catch {
    return { after: null, seen: 0 };
  }
}

/** Turns Graph errors into something staff can act on. */
export function explainImportError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|aborted|timeout/i.test(msg)) return "Couldn't reach Meta just now. Try again in a minute; messages already imported are skipped.";
  if (/decrypt|Unsupported state|auth tag/i.test(msg)) return "The saved login for this Page or number can't be read any more. Reconnect it under Facebook Pages (or WhatsApp), then import again.";
  if (/session has expired|access token|OAuthException|Error validating/i.test(msg)) return "Meta says the Page's login has expired. Reconnect it under Facebook Pages, then import again.";
  if (/permission|\(#200\)|\(#10\)|pages_messaging|instagram_manage_messages/i.test(msg)) return "Meta did not allow reading this inbox. Reconnect the Page under Facebook Pages and keep every permission switched on, then import again. Instagram also needs instagram_manage_messages approved by Meta. Meta said: " + msg;
  return msg;
}

/**
 * Imports recent Messenger or Instagram conversations from the Graph API as read history (never triggers AI) and
 * copies legacy MessengerThread/MessengerNote data (spec D2). One page of conversations per call; returns a cursor.
 */
export async function importMetaConversations(
  organizationId: string,
  socialAccountId: string,
  channel: "FACEBOOK" | "INSTAGRAM",
  actorUserId: string,
  rawCursor: string | null = null,
): Promise<ImportChunk> {
  const started = Date.now();
  const account = await prisma.socialAccount.findFirst({ where: { id: socialAccountId, organizationId, platform: "FACEBOOK", status: "CONNECTED" } });
  if (!account?.accessTokenCiphertext) throw new Error("Facebook Page is not connected");
  const token = decryptToken(account.accessTokenCiphertext);
  const pageId = account.externalAccountId;
  const ig = channel === "INSTAGRAM" ? await linkedInstagram(pageId, token) : null;
  if (channel === "INSTAGRAM" && !ig) throw new Error("No Instagram professional account is linked to this Page");
  const ownId = channel === "INSTAGRAM" ? ig!.id : pageId;

  const result: ImportResult = { conversations: 0, messages: 0, notesCopied: 0, skipped: 0 };
  const state = readMetaCursor(rawCursor);
  let after = state.after;
  let seen = state.seen;
  let more = true;
  while (more && seen < MAX_META_CONVERSATIONS && Date.now() - started < CHUNK_MS) {
    const page = await listConversationsPage(pageId, token, channel === "INSTAGRAM" ? "instagram" : "messenger", after ?? undefined);
    for (const c of page.data) {
      seen++;
      if (await importOneConversation(organizationId, socialAccountId, channel, c, ownId, pageId, ig?.id ?? null, result)) result.conversations++;
    }
    after = page.after;
    more = Boolean(after);
  }
  const done = !more || seen >= MAX_META_CONVERSATIONS;
  if (done) {
    await prisma.activityLog
      .create({ data: { organizationId, actorUserId, action: "SUPPORT_CONVERSATIONS_IMPORTED", entityType: "SocialAccount", entityId: socialAccountId, details: { channel, conversations: seen } } })
      .catch(() => null);
  }
  return { result, cursor: done ? null : JSON.stringify({ after, seen }), scanned: seen };
}

async function importOneConversation(
  organizationId: string,
  socialAccountId: string,
  channel: "FACEBOOK" | "INSTAGRAM",
  c: GraphConversation,
  ownId: string,
  pageId: string,
  igAccountId: string | null,
  result: ImportResult,
): Promise<boolean> {
  const customer = c.participants?.data?.find((p) => p.id && p.id !== ownId && p.id !== pageId);
  if (!customer?.id) return false;
  const name = customer.name || (customer.username ? "@" + customer.username : null);
  let conversationId: string | null = null;
  for (const m of c.messages?.data ?? []) {
    if (!m.id) continue;
    const fromCustomer = m.from?.id === customer.id;
    const attachments = graphAttachments(m);
    try {
      const r = await ingestMessage({
        organizationId,
        socialAccountId,
        channel,
        externalThreadId: customer.id,
        graphConversationId: c.id,
        igAccountId,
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
    } catch (e) {
      result.skipped++;
      console.error("[support-import] message skipped", m.id, e instanceof Error ? e.message : e);
    }
  }
  if (!conversationId) return false;
  if (channel === "FACEBOOK") result.notesCopied += await copyLegacyThread(organizationId, socialAccountId, c.id, conversationId);
  return true;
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
