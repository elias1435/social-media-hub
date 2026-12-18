import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PROVIDER_KINDS, priceOrNull, requireSystemAdmin, serializeProvider, validBaseUrl } from "@/lib/ai/admin";
import { sealApiKey } from "@/lib/ai/keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Only system administrators can manage AI providers." }, { status: 403 });

export async function GET() {
  if (!(await requireSystemAdmin())) return deny();
  const providers = await prisma.aiProvider.findMany({ orderBy: [{ priority: "asc" }, { createdAt: "asc" }] });
  return NextResponse.json({ providers: providers.map(serializeProvider) });
}

// POST { kind, label, baseUrl?, apiKey?, defaultModel?, inputPricePer1M?, outputPricePer1M?, enabled?, priority? }
export async function POST(req: NextRequest) {
  const admin = await requireSystemAdmin();
  if (!admin) return deny();
  const b = await req.json().catch(() => null);
  if (!b || !PROVIDER_KINDS.includes(b.kind)) return NextResponse.json({ error: "Choose a provider type" }, { status: 400 });
  const label = typeof b.label === "string" ? b.label.trim().slice(0, 80) : "";
  if (!label) return NextResponse.json({ error: "Give the provider a name" }, { status: 400 });
  const baseUrl = validBaseUrl(b.baseUrl);
  if (baseUrl === false) return NextResponse.json({ error: "Base URL must be an https:// address" }, { status: 400 });
  if (b.kind === "openai_compatible" && !baseUrl) return NextResponse.json({ error: "OpenAI-compatible providers need a base URL" }, { status: 400 });
  const inP = priceOrNull(b.inputPricePer1M), outP = priceOrNull(b.outputPricePer1M);
  if (inP === false || outP === false) return NextResponse.json({ error: "Prices must be positive numbers" }, { status: 400 });
  const key = typeof b.apiKey === "string" && b.apiKey.trim() ? sealApiKey(b.apiKey.slice(0, 500)) : {};
  const max = await prisma.aiProvider.aggregate({ _max: { priority: true } });
  const created = await prisma.aiProvider.create({
    data: {
      kind: b.kind,
      label,
      baseUrl,
      ...key,
      defaultModel: typeof b.defaultModel === "string" && b.defaultModel.trim() ? b.defaultModel.trim().slice(0, 150) : null,
      inputPricePer1M: inP,
      outputPricePer1M: outP,
      enabled: b.enabled === true,
      priority: Number.isInteger(b.priority) ? b.priority : (max._max.priority ?? 0) + 10,
    },
  });
  if (admin.organizationId) {
    await prisma.activityLog
      .create({ data: { organizationId: admin.organizationId, actorUserId: admin.userId, action: "AI_PROVIDER_CREATED", entityType: "AiProvider", entityId: created.id, details: { label, kind: b.kind, keySet: "apiKeyCiphertext" in key } } })
      .catch(() => null);
  }
  return NextResponse.json({ provider: serializeProvider(created) }, { status: 201 });
}
