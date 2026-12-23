import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isTask, requireSystemAdmin } from "@/lib/ai/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Only system administrators can change AI routing." }, { status: 403 });

/** scope: "global" | "org" | "<socialAccountId>" (the admin's own organization only). */
async function scopeOf(admin: { organizationId: string | null }, scope: string | null) {
  if (!scope || scope === "global") return { organizationId: null, socialAccountId: null };
  if (!admin.organizationId) return null;
  if (scope === "org") return { organizationId: admin.organizationId, socialAccountId: null };
  const acc = await prisma.socialAccount.findFirst({ where: { id: scope, organizationId: admin.organizationId }, select: { id: true } });
  return acc ? { organizationId: admin.organizationId, socialAccountId: acc.id } : null;
}

export async function GET(req: NextRequest) {
  const admin = await requireSystemAdmin();
  if (!admin) return deny();
  const scope = await scopeOf(admin, req.nextUrl.searchParams.get("scope"));
  if (!scope) return NextResponse.json({ error: "Unknown scope" }, { status: 400 });
  const routes = await prisma.aiRoute.findMany({ where: scope, select: { task: true, providerId: true, model: true } });
  const accounts = admin.organizationId
    ? await prisma.socialAccount.findMany({ where: { organizationId: admin.organizationId, platform: { in: ["FACEBOOK", "WHATSAPP"] }, NOT: { platform: "WHATSAPP", status: "DISCONNECTED" } }, select: { id: true, name: true, platform: true }, orderBy: { name: "asc" } })
    : [];
  return NextResponse.json({ routes, accounts });
}

// PUT { scope, routes: [{ task, providerId | null, model }] } — providerId null removes the override.
export async function PUT(req: NextRequest) {
  const admin = await requireSystemAdmin();
  if (!admin) return deny();
  const b = await req.json().catch(() => null);
  const scope = await scopeOf(admin, typeof b?.scope === "string" ? b.scope : null);
  if (!scope || !Array.isArray(b?.routes)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  for (const r of b.routes) {
    if (!isTask(r?.task)) return NextResponse.json({ error: "Unknown task" }, { status: 400 });
    await prisma.aiRoute.deleteMany({ where: { ...scope, task: r.task } });
    if (!r.providerId) continue;
    const provider = await prisma.aiProvider.findUnique({ where: { id: String(r.providerId) }, select: { id: true, defaultModel: true } });
    if (!provider) return NextResponse.json({ error: "Unknown provider" }, { status: 400 });
    const model = (typeof r.model === "string" && r.model.trim()) || provider.defaultModel;
    if (!model) return NextResponse.json({ error: "Pick a model for " + r.task }, { status: 400 });
    await prisma.aiRoute.create({ data: { ...scope, task: r.task, providerId: provider.id, model: model.slice(0, 150) } });
  }
  if (admin.organizationId) {
    await prisma.activityLog.create({ data: { organizationId: admin.organizationId, actorUserId: admin.userId, action: "AI_ROUTING_UPDATED", entityType: "AiRoute", entityId: b.scope ?? "global", details: { routes: b.routes.map((r: { task: string; providerId?: string; model?: string }) => ({ task: r.task, providerId: r.providerId ?? null, model: r.model ?? null })) } } }).catch(() => null);
  }
  return NextResponse.json({ ok: true });
}
