import "server-only";
import crypto from "crypto";

const GRAPH = "https://graph.facebook.com/v26.0";

type GraphInit = { method?: string; body?: unknown; query?: Record<string, string> };

export async function waGraph<T = any>(path: string, token: string, init: GraphInit = {}): Promise<T> {
  const url = new URL(`${GRAPH}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) throw new Error(json?.error?.message ?? `Graph error ${res.status}`);
  return json as T;
}

export async function exchangeCodeForToken(code: string): Promise<string> {
  const url = new URL(`${GRAPH}/oauth/access_token`);
  url.searchParams.set("client_id", process.env.META_APP_ID ?? "");
  url.searchParams.set("client_secret", process.env.META_APP_SECRET ?? "");
  url.searchParams.set("code", code);
  const res = await fetch(url, { cache: "no-store" });
  const json = await res.json();
  if (!res.ok || !json.access_token) throw new Error(json?.error?.message ?? "Token exchange failed");
  return json.access_token as string;
}

export function verifyMetaSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.META_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const given = header.slice(7);
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"));
}

export function sendText(phoneNumberId: string, token: string, to: string, body: string) {
  return waGraph<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, token, {
    body: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { preview_url: false, body },
    },
  });
}

export function subscribeAppToWaba(wabaId: string, token: string) {
  return waGraph(`${wabaId}/subscribed_apps`, token, { method: "POST" });
}

export type WaPhoneNumber = {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  is_on_biz_app?: boolean;
  platform_type?: string;
};

export function getPhoneNumber(phoneNumberId: string, token: string) {
  return waGraph<WaPhoneNumber>(phoneNumberId, token, {
    query: { fields: "display_phone_number,verified_name,quality_rating,is_on_biz_app,platform_type" },
  });
}

export function listWabaPhoneNumbers(wabaId: string, token: string) {
  return waGraph<{ data: { id: string }[] }>(`${wabaId}/phone_numbers`, token, { query: { fields: "id" } });
}

export function requestSmbSync(phoneNumberId: string, token: string, syncType: "smb_app_state_sync" | "history") {
  return waGraph(`${phoneNumberId}/smb_app_data`, token, {
    body: { messaging_product: "whatsapp", sync_type: syncType },
  });
}

export type WaTemplate = {
  id: string;
  name: string;
  status: string;
  category: string;
  language: string;
  components?: Array<{ type: string; text?: string }>;
};

export function listTemplates(wabaId: string, token: string) {
  return waGraph<{ data: WaTemplate[] }>(`${wabaId}/message_templates`, token, {
    query: { fields: "id,name,status,category,language,components", limit: "100" },
  });
}

export function createTemplate(wabaId: string, token: string, template: Record<string, unknown>) {
  return waGraph<{ id: string; status: string; category: string }>(`${wabaId}/message_templates`, token, {
    body: template,
  });
}

// --- Support Suite additions -------------------------------------------------

export function sendTemplate(
  phoneNumberId: string,
  token: string,
  to: string,
  name: string,
  language: string,
  bodyParams: string[] = [],
) {
  const template: Record<string, unknown> = { name, language: { code: language } };
  if (bodyParams.length) {
    template.components = [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }];
  }
  return waGraph<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, token, {
    body: { messaging_product: "whatsapp", recipient_type: "individual", to, type: "template", template },
  });
}

export async function uploadMedia(phoneNumberId: string, token: string, file: Blob, filename: string): Promise<string> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", file.type || "application/octet-stream");
  form.set("file", file, filename);
  const res = await fetch(`${GRAPH}/${phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(60000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.id) throw new Error(json?.error?.message ?? `Media upload failed (${res.status})`);
  return String(json.id);
}

export type WaMediaKind = "image" | "audio" | "video" | "document";

export function sendMedia(
  phoneNumberId: string,
  token: string,
  to: string,
  kind: WaMediaKind,
  mediaId: string,
  opts: { caption?: string; filename?: string } = {},
) {
  const media: Record<string, unknown> = { id: mediaId };
  if (opts.caption && kind !== "audio") media.caption = opts.caption;
  if (opts.filename && kind === "document") media.filename = opts.filename;
  return waGraph<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, token, {
    body: { messaging_product: "whatsapp", recipient_type: "individual", to, type: kind, [kind]: media },
  });
}

/** Returns a short-lived download URL for a WhatsApp media id (download it with the same bearer token). */
export function getMediaInfo(mediaId: string, token: string) {
  return waGraph<{ url: string; mime_type?: string; file_size?: number }>(mediaId, token);
}

/** Sends an image/video/document by public https link (used for catalog photos and videos chosen by the AI). */
export function sendMediaLink(phoneNumberId: string, token: string, to: string, kind: "image" | "video" | "document", link: string, caption?: string) {
  const media: Record<string, unknown> = { link };
  if (caption) media.caption = caption;
  return waGraph<{ messages?: { id: string }[] }>(`${phoneNumberId}/messages`, token, {
    body: { messaging_product: "whatsapp", recipient_type: "individual", to, type: kind, [kind]: media },
  });
}
