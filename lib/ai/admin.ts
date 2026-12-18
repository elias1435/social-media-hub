import "server-only";
import { auth } from "@/auth";
import { maskLast4 } from "@/lib/ai/keys";
import { AI_TASKS, type AiProviderKind, type AiTask } from "@/lib/ai/types";

export const PROVIDER_KINDS: AiProviderKind[] = ["gemini", "openai", "anthropic", "openai_compatible"];

/** System admins only (brief §4.2a). Returns the user or null. */
export async function requireSystemAdmin() {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.isSystemAdmin) return null;
  return { userId: user.id, organizationId: user.organizationId ?? null };
}

export function isTask(v: unknown): v is AiTask {
  return typeof v === "string" && (AI_TASKS as string[]).includes(v);
}

/** https only; plain http is accepted for localhost (local OpenAI-compatible servers / tests). */
export function validBaseUrl(raw: unknown): string | null | false {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string" || raw.length > 500) return false;
  try {
    const u = new URL(raw.trim());
    if (u.username || u.password) return false;
    if (u.protocol === "https:") return u.toString().replace(/\/+$/, "");
    if (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return u.toString().replace(/\/+$/, "");
    return false;
  } catch {
    return false;
  }
}

export function priceOrNull(v: unknown): number | null | false {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 100000 ? n : false;
}

type ProviderRow = {
  id: string;
  kind: string;
  label: string;
  baseUrl: string | null;
  apiKeyLast4: string | null;
  apiKeyCiphertext: string | null;
  defaultModel: string | null;
  inputPricePer1M: unknown;
  outputPricePer1M: unknown;
  enabled: boolean;
  priority: number;
  lastTestOk: boolean | null;
  lastTestAt: Date | null;
  lastTestLatencyMs: number | null;
  lastTestError: string | null;
};

/** Browser-safe view of a provider: the key itself never leaves the server. */
export function serializeProvider(p: ProviderRow) {
  return {
    id: p.id,
    kind: p.kind,
    label: p.label,
    baseUrl: p.baseUrl,
    keyMask: maskLast4(p.apiKeyLast4),
    hasKey: Boolean(p.apiKeyCiphertext),
    defaultModel: p.defaultModel,
    inputPricePer1M: p.inputPricePer1M == null ? null : Number(p.inputPricePer1M),
    outputPricePer1M: p.outputPricePer1M == null ? null : Number(p.outputPricePer1M),
    enabled: p.enabled,
    priority: p.priority,
    lastTestOk: p.lastTestOk,
    lastTestAt: p.lastTestAt?.toISOString() ?? null,
    lastTestLatencyMs: p.lastTestLatencyMs,
    lastTestError: p.lastTestError,
  };
}
export type ProviderView = ReturnType<typeof serializeProvider>;
