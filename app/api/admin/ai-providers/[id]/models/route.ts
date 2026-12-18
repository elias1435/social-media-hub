import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSystemAdmin } from "@/lib/ai/admin";
import { envApiKey, openApiKey } from "@/lib/ai/keys";
import { adapterFor } from "@/lib/ai/router";
import type { AiProviderKind } from "@/lib/ai/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET — the provider's live model list (so no model names are hard-coded here).
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/admin/ai-providers/[id]/models">) {
  if (!(await requireSystemAdmin())) return NextResponse.json({ error: "Only system administrators can manage AI providers." }, { status: 403 });
  const { id } = await ctx.params;
  const p = await prisma.aiProvider.findUnique({ where: { id } });
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const apiKey = openApiKey(p.apiKeyCiphertext) ?? envApiKey(p.kind as AiProviderKind);
  if (!apiKey) return NextResponse.json({ error: "Add an API key first." }, { status: 400 });
  try {
    const models = await adapterFor(p.kind as AiProviderKind).listModels({ kind: p.kind as AiProviderKind, apiKey, baseUrl: p.baseUrl }, AbortSignal.timeout(15000));
    return NextResponse.json({ models: models.slice(0, 500) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load models", models: [] }, { status: 502 });
  }
}
