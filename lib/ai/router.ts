import "server-only";
import { prisma } from "@/lib/prisma";
import { anthropicAdapter } from "@/lib/ai/providers/anthropic";
import { geminiAdapter } from "@/lib/ai/providers/gemini";
import { openAiCompatibleAdapter } from "@/lib/ai/providers/openai-compatible";
import { envApiKey, openApiKey } from "@/lib/ai/keys";
import { estimateCostUsd, logAiUsage } from "@/lib/ai/usage";
import { AiProviderError, type AiAdapter, type AiProviderKind, type AiRequest, type AiResponse, type AiTask } from "@/lib/ai/types";

export const AI_TIMEOUT_MS = 20_000;

export function adapterFor(kind: AiProviderKind): AiAdapter {
  if (kind === "anthropic") return anthropicAdapter;
  if (kind === "gemini") return geminiAdapter;
  return openAiCompatibleAdapter;
}

export type AiCandidate = {
  providerId: string | null; // null = env fallback
  label: string;
  kind: AiProviderKind;
  baseUrl: string | null;
  apiKey: string;
  model: string;
  inPrice: number | null;
  outPrice: number | null;
};

type ProviderRow = Awaited<ReturnType<typeof prisma.aiProvider.findMany>>[number];

function candidateOf(p: ProviderRow, model: string | null | undefined): AiCandidate | null {
  const apiKey = openApiKey(p.apiKeyCiphertext) ?? envApiKey(p.kind as AiProviderKind);
  const m = model?.trim() || p.defaultModel?.trim();
  if (!apiKey || !m) return null;
  return {
    providerId: p.id,
    label: p.label,
    kind: p.kind as AiProviderKind,
    baseUrl: p.baseUrl,
    apiKey,
    model: m,
    inPrice: p.inputPricePer1M == null ? null : Number(p.inputPricePer1M),
    outPrice: p.outputPricePer1M == null ? null : Number(p.outputPricePer1M),
  };
}

function envCandidate(): AiCandidate | null {
  const kind = (process.env.AI_PROVIDER || "").trim() as AiProviderKind;
  const model = process.env.AI_MODEL?.trim();
  if (!["gemini", "openai", "anthropic"].includes(kind) || !model) return null;
  const apiKey = envApiKey(kind);
  if (!apiKey) return null;
  return { providerId: null, label: kind + " (env)", kind, baseUrl: null, apiKey, model, inPrice: null, outPrice: null };
}

/**
 * Resolves the provider chain for a task: the routed provider (page → organization → global), else the first
 * enabled provider by priority; then ONE fallback = the next enabled provider (brief §4.2a).
 */
export async function resolveCandidates(task: AiTask, organizationId: string | null, socialAccountId: string | null): Promise<AiCandidate[]> {
  const providers = await prisma.aiProvider.findMany({ where: { enabled: true }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }] });
  const routes = await prisma.aiRoute.findMany({
    where: {
      task,
      OR: [
        ...(socialAccountId ? [{ organizationId, socialAccountId }] : []),
        ...(organizationId ? [{ organizationId, socialAccountId: null }] : []),
        { organizationId: null, socialAccountId: null },
      ],
    },
  });
  const pick =
    (socialAccountId && routes.find((r) => r.socialAccountId === socialAccountId)) ||
    (organizationId && routes.find((r) => r.organizationId === organizationId && !r.socialAccountId)) ||
    routes.find((r) => !r.organizationId && !r.socialAccountId);

  const chain: AiCandidate[] = [];
  const routed = pick ? providers.find((p) => p.id === pick.providerId) : undefined;
  const primary = routed ? candidateOf(routed, pick!.model) : null;
  if (primary) chain.push(primary);
  // Tasks other than chat_reply only run when explicitly routed (e.g. vision needs an image-capable model).
  if (!primary && task !== "chat_reply") return chain;
  for (const p of providers) {
    if (chain.length >= 2) break;
    if (chain.some((c) => c.providerId === p.id)) continue;
    const c = candidateOf(p, null);
    if (c) chain.push(c);
  }
  if (!chain.length) {
    const env = envCandidate();
    if (env) chain.push(env);
  }
  return chain;
}

export type GenerateContext = { organizationId: string; conversationId?: string | null; task: AiTask; sandbox?: boolean };
export type GenerateResult = { response: AiResponse; candidate: AiCandidate; fallbackUsed: boolean };

/** Calls the chain in order with a timeout per attempt. Every attempt is logged in AiUsage (never the key). */
export async function generateWith(chain: AiCandidate[], ctx: GenerateContext, req: AiRequest): Promise<GenerateResult> {
  if (!chain.length) throw new AiProviderError("No AI provider is configured for " + ctx.task, null, false);
  let lastError: unknown = null;
  for (let i = 0; i < chain.length; i++) {
    const c = chain[i];
    const started = Date.now();
    try {
      const response = await adapterFor(c.kind).chat({ kind: c.kind, apiKey: c.apiKey, baseUrl: c.baseUrl, model: c.model }, req, AbortSignal.timeout(AI_TIMEOUT_MS));
      await logAiUsage({
        organizationId: ctx.organizationId,
        conversationId: ctx.conversationId,
        task: ctx.task,
        providerId: c.providerId,
        providerLabel: c.label,
        model: c.model,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
        estimatedCostUsd: estimateCostUsd(response.inputTokens, response.outputTokens, c.inPrice, c.outPrice),
        latencyMs: Date.now() - started,
        ok: true,
        fallbackUsed: i > 0,
        sandbox: ctx.sandbox,
      });
      return { response, candidate: c, fallbackUsed: i > 0 };
    } catch (e) {
      lastError = e;
      const message = e instanceof Error ? (e.name === "TimeoutError" ? `Timed out after ${AI_TIMEOUT_MS / 1000}s` : e.message) : "Unknown provider error";
      await logAiUsage({ organizationId: ctx.organizationId, conversationId: ctx.conversationId, task: ctx.task, providerId: c.providerId, providerLabel: c.label, model: c.model, latencyMs: Date.now() - started, ok: false, fallbackUsed: i > 0, error: message, sandbox: ctx.sandbox });
      console.warn(`[ai] ${c.label} failed for ${ctx.task}: ${message}`);
    }
  }
  throw lastError instanceof AiProviderError ? lastError : new AiProviderError(lastError instanceof Error ? lastError.message : "All AI providers failed");
}
