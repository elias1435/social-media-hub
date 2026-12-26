import "server-only";
import { graphGet } from "@/lib/meta-connection";

const GRAPH = "https://graph.facebook.com/v26.0";

/** Webhook fields the Support inbox needs on every connected Page. */
export const PAGE_SUBSCRIBED_FIELDS = ["messages", "message_echoes", "message_reads", "message_deliveries", "messaging_postbacks"];

export class MetaSendError extends Error {
  constructor(
    message: string,
    public code: "META_APP_REVIEW_REQUIRED" | "META_MESSAGING_WINDOW" | "META_PERMISSION_DENIED" | "META_SEND_REJECTED",
    public metaCode: number | null,
  ) {
    super(message);
  }
}

// Same classification as app/api/facebook/messages/reply/route.ts so staff see the same guidance.
function classify(error: { message?: unknown; code?: unknown } | undefined): MetaSendError {
  const msg = typeof error?.message === "string" ? error.message : "Meta rejected this message. Check permissions and the messaging window.";
  const code = typeof error?.code === "number" ? error.code : null;
  const reviewRequired = /cannot message users who are not admins|developers or testers|permission is reviewed|app is live/i.test(msg);
  const windowExpired = /24.hour|messaging window|outside the allowed|outside.*window/i.test(msg);
  return new MetaSendError(
    msg,
    reviewRequired ? "META_APP_REVIEW_REQUIRED" : windowExpired ? "META_MESSAGING_WINDOW" : code === 10 || code === 200 ? "META_PERMISSION_DENIED" : "META_SEND_REJECTED",
    code,
  );
}

/** Sends a Messenger or Instagram text reply through the Page (Send API). Returns the message id. */
export async function sendMetaText(pageId: string, token: string, recipientId: string, text: string): Promise<string> {
  const res = await fetch(`${GRAPH}/${encodeURIComponent(pageId)}/messages`, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: recipientId }, message: { text }, messaging_type: "RESPONSE" }),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.message_id) throw classify(data.error);
  return String(data.message_id);
}

/** Uploads and sends one attachment (image/audio/video/file) in a single Send API call. */
export async function sendMetaAttachment(
  pageId: string,
  token: string,
  recipientId: string,
  kind: "image" | "audio" | "video" | "file",
  file: Blob,
  filename: string,
): Promise<string> {
  const form = new FormData();
  form.set("recipient", JSON.stringify({ id: recipientId }));
  form.set("messaging_type", "RESPONSE");
  form.set("message", JSON.stringify({ attachment: { type: kind, payload: { is_reusable: false } } }));
  form.set("filedata", file, filename);
  const res = await fetch(`${GRAPH}/${encodeURIComponent(pageId)}/messages`, {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(60000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.message_id) throw classify(data.error);
  return String(data.message_id);
}

/** Subscribes the app to the Page's messaging webhooks. Requires the Page token. */
export async function subscribePage(pageId: string, token: string): Promise<void> {
  const body = new URLSearchParams({ subscribed_fields: PAGE_SUBSCRIBED_FIELDS.join(",") });
  const res = await fetch(`${GRAPH}/${encodeURIComponent(pageId)}/subscribed_apps`, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success !== true) throw new Error(data.error?.message || "Page webhook subscription failed");
}

/** Lists the webhook fields this app is subscribed to on a Page (empty when not subscribed). */
export async function pageSubscribedFields(pageId: string, token: string): Promise<string[]> {
  const appId = process.env.META_APP_ID;
  const result = await graphGet<{ data?: Array<{ id?: string; subscribed_fields?: string[] }> }>("/" + encodeURIComponent(pageId) + "/subscribed_apps", token);
  const app = (result.data || []).find((a) => !appId || a.id === appId);
  return app?.subscribed_fields || [];
}

/** The Instagram professional account linked to a Page, if any. */
export async function linkedInstagram(pageId: string, token: string): Promise<{ id: string; username?: string } | null> {
  const r = await graphGet<{ instagram_business_account?: { id: string; username?: string } }>("/" + encodeURIComponent(pageId), token, {
    fields: "instagram_business_account{id,username}",
  });
  return r.instagram_business_account?.id ? r.instagram_business_account : null;
}

/** Best-effort customer profile (needs messaging permission; returns null when Meta refuses). */
export async function fetchMetaProfile(userId: string, token: string, channel: "FACEBOOK" | "INSTAGRAM") {
  try {
    const fields = channel === "INSTAGRAM" ? "name,username,profile_pic" : "name,profile_pic";
    const p = await graphGet<{ name?: string; username?: string; profile_pic?: string }>("/" + encodeURIComponent(userId), token, { fields });
    return { name: p.name || (p.username ? "@" + p.username : null), avatarUrl: p.profile_pic || null };
  } catch {
    return null;
  }
}

export type GraphConversation = {
  id: string;
  updated_time?: string;
  participants?: { data?: Array<{ id?: string; name?: string; username?: string }> };
  messages?: {
    data?: Array<{
      id?: string;
      message?: string;
      created_time?: string;
      from?: { id?: string; name?: string; username?: string };
      attachments?: { data?: Array<{ mime_type?: string; name?: string; file_url?: string; image_data?: { url?: string }; video_data?: { url?: string } }> };
    }>;
  };
};

/** Recent conversations for import (Messenger or Instagram). */
export async function listRecentConversations(pageId: string, token: string, platform: "messenger" | "instagram", maxPages = 2) {
  const out: GraphConversation[] = [];
  let next: string | undefined = "/" + encodeURIComponent(pageId) + "/conversations";
  for (let i = 0; i < maxPages && next; i++) {
    const params: Record<string, string> = next.startsWith("/")
      ? {
          platform,
          fields: "id,updated_time,participants,messages.limit(50){id,message,created_time,from,attachments{mime_type,name,file_url,image_data,video_data}}",
          limit: "40",
        }
      : {};
    const page: { data?: GraphConversation[]; paging?: { next?: string } } = await graphGet(next, token, params);
    out.push(...(page.data || []));
    next = page.paging?.next;
  }
  return out;
}

/**
 * One page of recent conversations for the chunked import. `after` is Meta's paging cursor (no token inside),
 * returned only when there is a next page.
 */
export async function listConversationsPage(pageId: string, token: string, platform: "messenger" | "instagram", after?: string, limit = 8) {
  const params: Record<string, string> = {
    platform,
    fields: "id,updated_time,participants,messages.limit(50){id,message,created_time,from,attachments{mime_type,name,file_url,image_data,video_data}}",
    limit: String(limit),
  };
  if (after) params.after = after;
  const page = await graphGet<{ data?: GraphConversation[]; paging?: { next?: string; cursors?: { after?: string } } }>("/" + encodeURIComponent(pageId) + "/conversations", token, params);
  return { data: page.data || [], after: page.paging?.next ? page.paging.cursors?.after ?? null : null };
}

/** Oldest message time Meta returns for the Page's conversation with this person (null when there is none). */
export async function oldestMessageWithUser(pageId: string, token: string, platform: "messenger" | "instagram", userId: string): Promise<Date | null> {
  const page = await graphGet<{ data?: Array<{ messages?: { data?: Array<{ created_time?: string }>; paging?: { next?: string } } }> }>(
    "/" + encodeURIComponent(pageId) + "/conversations",
    token,
    { platform, user_id: userId, fields: "messages.limit(100){created_time}" },
  );
  let oldest: Date | null = null;
  for (const c of page.data ?? []) {
    for (const m of c.messages?.data ?? []) {
      const t = m.created_time ? new Date(m.created_time) : null;
      if (t && !Number.isNaN(t.getTime()) && (!oldest || t < oldest)) oldest = t;
    }
  }
  return oldest;
}

/** Hosts we allow the media proxy to fetch Meta CDN URLs from (prevents SSRF through stored URLs). */
export function isMetaCdnUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && /(^|\.)(fbcdn\.net|fbsbx\.com|facebook\.com|cdninstagram\.com|whatsapp\.net|fbcdn\.com)$/i.test(u.hostname);
  } catch {
    return false;
  }
}

/** Sends an image or video by public https URL through the Send API (Meta downloads it). */
export async function sendMetaMediaUrl(pageId: string, token: string, recipientId: string, kind: "image" | "video", url: string): Promise<string> {
  const res = await fetch(`${GRAPH}/${encodeURIComponent(pageId)}/messages`, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: recipientId }, messaging_type: "RESPONSE", message: { attachment: { type: kind, payload: { url, is_reusable: true } } } }),
    cache: "no-store",
    signal: AbortSignal.timeout(kind === "video" ? 60000 : 30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.message_id) throw classify(data.error);
  return String(data.message_id);
}
