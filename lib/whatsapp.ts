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
