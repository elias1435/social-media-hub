import "server-only";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";

// Phase 6: phone line settings. The SIP password is stored encrypted and never leaves the server.

export type CallSettingsView = {
  enabled: boolean;
  providerName: string;
  sipWssUrl: string;
  sipDomain: string;
  username: string;
  passwordSaved: boolean;
  callerNumber: string;
  recordCalls: boolean;
  lastTestOk: boolean | null;
  lastTestAt: string | null;
  lastTestError: string | null;
  updatedAt: string | null;
};

type Row = Awaited<ReturnType<typeof prisma.callSettings.findUnique>>;

export function serializeCallSettings(r: Row): CallSettingsView {
  return {
    enabled: r?.enabled ?? false,
    providerName: r?.providerName ?? "",
    sipWssUrl: r?.sipWssUrl ?? "",
    sipDomain: r?.sipDomain ?? "",
    username: r?.username ?? "",
    passwordSaved: Boolean(r?.passwordCiphertext),
    callerNumber: r?.callerNumber ?? "",
    recordCalls: r?.recordCalls ?? false,
    lastTestOk: r?.lastTestOk ?? null,
    lastTestAt: r?.lastTestAt?.toISOString() ?? null,
    lastTestError: r?.lastTestError ?? null,
    updatedAt: r?.updatedAt?.toISOString() ?? null,
  };
}

export function missingCallFields(r: Row): string[] {
  const missing: string[] = [];
  if (!r?.sipWssUrl) missing.push("server");
  if (!r?.sipDomain) missing.push("domain");
  if (!r?.username) missing.push("username");
  if (!r?.passwordCiphertext) missing.push("password");
  if (!r?.callerNumber) missing.push("callerNumber");
  return missing;
}

// What the inbox shows on the Call button.
export type CallStatus = { state: "NOT_SET_UP" | "OFF" | "SAVED"; providerName: string | null; callerNumber: string | null };

export async function callStatus(organizationId: string): Promise<CallStatus> {
  const r = await prisma.callSettings.findUnique({ where: { organizationId } });
  const configured = r !== null && missingCallFields(r).length === 0;
  return {
    state: !configured ? "NOT_SET_UP" : r.enabled ? "SAVED" : "OFF",
    providerName: configured ? r.providerName : null,
    callerNumber: configured ? r.callerNumber : null,
  };
}

export function validWssUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "wss:" && Boolean(u.hostname);
  } catch {
    return false;
  }
}

// Opens a WebSocket to the provider with the "sip" subprotocol and closes it. Checks that the server is
// reachable over WSS; it does not register or place a call, so the password is not sent.
export async function testSipServer(url: string, timeoutMs = 6000): Promise<{ ok: boolean; error?: string; latencyMs: number }> {
  const started = Date.now();
  return new Promise((resolve) => {
    let done = false;
    let ws: WebSocket;
    const finish = (ok: boolean, error?: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {}
      resolve({ ok, error, latencyMs: Date.now() - started });
    };
    const timer = setTimeout(() => finish(false, "No answer from the server within " + Math.round(timeoutMs / 1000) + " seconds"), timeoutMs);
    try {
      ws = new WebSocket(url, "sip");
      ws.addEventListener("open", () => finish(true));
      ws.addEventListener("error", () => finish(false, "Could not open a secure WebSocket (wss) connection to the server"));
      ws.addEventListener("close", (e) => finish(false, "The server closed the connection (code " + e.code + ")"));
    } catch (e) {
      finish(false, e instanceof Error ? e.message : "Invalid server address");
    }
  });
}

// For the later dialer (server side only).
export function callPassword(r: NonNullable<Row>) {
  return r.passwordCiphertext ? decryptToken(r.passwordCiphertext) : null;
}
