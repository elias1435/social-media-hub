import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { priceOrNull, requireSystemAdmin, serializeProvider, validBaseUrl } from "@/lib/ai/admin";
import { sealApiKey } from "@/lib/ai/keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Only system administrators can manage AI providers." }, { status: 403 });
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

// PATCH { label?, baseUrl?, apiKey? (write-only), clearKey?, defaultModel?, inputPricePer1M?, outputPricePer1M?, enabled?, priority? }
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/ai-providers/[id]">) {
  const admin = await requireSystemAdmin();
  if (!admin) return deny();
  const { id } = await ctx.params;
  const current = await prisma.aiProvider.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return bad("Invalid request");
  const data: Prisma.AiProviderUpdateInput = {};
  const changed: string[] = [];
  if ("label" in b) {
    const label = typeof b.label === "string" ? b.label.trim().slice(0, 80) : "";
    if (!label) return bad("Give the provider a name");
    data.label = label;
    changed.push("label");
  }
  if ("baseUrl" in b) {
    const baseUrl = validBaseUrl(b.baseUrl);
    if (baseUrl === false) return bad("Base URL must be an https:// address");
    if (current.kind === "openai_compatible" && !baseUrl) return bad("OpenAI-compatible providers need a base URL");
    data.baseUrl = baseUrl;
    changed.push("baseUrl");
  }
  if (typeof b.apiKey === "string" && b.apiKey.trim()) {
    Object.assign(data, sealApiKey(b.apiKey.slice(0, 500)), { lastTestOk: null, lastTestError: null, lastTestAt: null, lastTestLatencyMs: null });
    changed.push("apiKey");
  } else if (b.clearKey === true) {
    Object.assign(data, { apiKeyCiphertext: null, apiKeyLast4: null });
    changed.push("apiKeyCleared");
  }
  if ("defaultModel" in b) {
    data.defaultModel = typeof b.defaultModel === "string" && b.defaultModel.trim() ? b.defaultModel.trim().slice(0, 150) : null;
    changed.push("defaultModel");
  }
  for (const k of ["inputPricePer1M", "outputPricePer1M"] as const) {
    if (k in b) {
      const v = priceOrNull(b[k]);
      if (v === false) return bad("Prices must be positive numbers");
      data[k] = v;
      changed.push(k);
    }
  }
  if ("enabled" in b) {
    if (typeof b.enabled !== "boolean") return bad("Invalid switch");
    data.enabled = b.enabled;
    changed.push("enabled");
  }
  if ("priority" in b) {
    if (!Number.isInteger(b.priority) || b.priority < 0 || b.priority > 100000) return bad("Priority must be a whole number");
    data.priority = b.priority;
    changed.push("priority");
  }
  const updated = await prisma.aiProvider.update({ where: { id }, data });
  if (admin.organizationId && changed.length) {
    // Never log key values; only which fields changed.
    await prisma.activityLog
      .create({ data: { organizationId: admin.organizationId, actorUserId: admin.userId, action: changed.includes("apiKey") ? "AI_PROVIDER_KEY_CHANGED" : "AI_PROVIDER_UPDATED", entityType: "AiProvider", entityId: id, details: { label: updated.label, changed } } })
      .catch(() => null);
  }
  return NextResponse.json({ provider: serializeProvider(updated) });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/admin/ai-providers/[id]">) {
  const admin = await requireSystemAdmin();
  if (!admin) return deny();
  const { id } = await ctx.params;
  const current = await prisma.aiProvider.findUnique({ where: { id }, select: { label: true } });
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.aiProvider.delete({ where: { id } });
  if (admin.organizationId) {
    await prisma.activityLog.create({ data: { organizationId: admin.organizationId, actorUserId: admin.userId, action: "AI_PROVIDER_DELETED", entityType: "AiProvider", entityId: id, details: { label: current.label } } }).catch(() => null);
  }
  return NextResponse.json({ ok: true });
}
