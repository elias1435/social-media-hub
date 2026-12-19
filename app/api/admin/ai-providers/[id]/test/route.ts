import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSystemAdmin, serializeProvider } from "@/lib/ai/admin";
import { envApiKey, openApiKey } from "@/lib/ai/keys";
import { AI_TIMEOUT_MS, adapterFor } from "@/lib/ai/router";
import { estimateCostUsd, logAiUsage } from "@/lib/ai/usage";
import type { AiProviderKind } from "@/lib/ai/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST { model? } — a tiny real call; stores and returns success + latency.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/ai-providers/[id]/test">) {
  const admin = await requireSystemAdmin();
  if (!admin) return NextResponse.json({ error: "Only system administrators can test AI providers." }, { status: 403 });
  const { id } = await ctx.params;
  const p = await prisma.aiProvider.findUnique({ where: { id } });
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const model = (typeof body?.model === "string" && body.model.trim()) || p.defaultModel;
  const apiKey = openApiKey(p.apiKeyCiphertext) ?? envApiKey(p.kind as AiProviderKind);
  if (!apiKey) return NextResponse.json({ error: "Add an API key first." }, { status: 400 });
  if (!model) return NextResponse.json({ error: "Pick a default model first (use Load models)." }, { status: 400 });

  const started = Date.now();
  let ok = false;
  let error: string | null = null;
  let reply = "";
  let tokens = { in: 0, out: 0 };
  try {
    const r = await adapterFor(p.kind as AiProviderKind).chat(
      { kind: p.kind as AiProviderKind, apiKey, baseUrl: p.baseUrl, model },
      { system: "You are a connection test.", messages: [{ role: "user", content: "Reply with the single word OK." }], maxTokens: 256 },
      AbortSignal.timeout(AI_TIMEOUT_MS),
    );
    ok = true;
    reply = r.text.slice(0, 60);
    tokens = { in: r.inputTokens, out: r.outputTokens };
  } catch (e) {
    error = e instanceof Error ? (e.name === "TimeoutError" ? `Timed out after ${AI_TIMEOUT_MS / 1000}s` : e.message) : "Test failed";
  }
  const latency = Date.now() - started;
  const updated = await prisma.aiProvider.update({ where: { id }, data: { lastTestOk: ok, lastTestAt: new Date(), lastTestLatencyMs: latency, lastTestError: error?.slice(0, 1000) ?? null } });
  if (admin.organizationId) {
    await logAiUsage({
      organizationId: admin.organizationId,
      task: "provider_test",
      providerId: p.id,
      providerLabel: p.label,
      model,
      inputTokens: tokens.in,
      outputTokens: tokens.out,
      estimatedCostUsd: estimateCostUsd(tokens.in, tokens.out, p.inputPricePer1M == null ? null : Number(p.inputPricePer1M), p.outputPricePer1M == null ? null : Number(p.outputPricePer1M)),
      latencyMs: latency,
      ok,
      error,
      sandbox: true,
    });
  }
  return NextResponse.json({ ok, latencyMs: latency, error, reply, provider: serializeProvider(updated) });
}
