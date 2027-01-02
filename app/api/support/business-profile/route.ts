import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { moneyOrNull, resolveScope, textOrNull } from "@/lib/support/ai-scope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TEXT_FIELDS: [string, number][] = [
  ["businessName", 190],
  ["phone", 60],
  ["paymentMethods", 2000],
  ["openingHours", 2000],
  ["deliveryPolicy", 4000],
  ["refundPolicy", 4000],
  ["servicesSummary", 4000],
  ["deliveryZonesNote", 2000],
  ["language", 60],
  ["tone", 190],
  ["faq", 8000],
  ["customInstructions", 6000],
];

function view(p: Record<string, unknown> | null) {
  const out: Record<string, unknown> = {};
  for (const [k] of TEXT_FIELDS) out[k] = (p?.[k] as string | null) ?? "";
  out.deliveryChargeInside = p?.deliveryChargeInside == null ? "" : String(Number(p.deliveryChargeInside));
  out.deliveryChargeOutside = p?.deliveryChargeOutside == null ? "" : String(Number(p.deliveryChargeOutside));
  out.useEmoji = Boolean(p?.useEmoji);
  return out;
}

export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const scope = await resolveScope(access.organizationId, req.nextUrl.searchParams.get("scope"));
  if (!scope) return fail("Unknown page or number", 404);
  const row = await prisma.businessProfile.findFirst({ where: { organizationId: access.organizationId, socialAccountId: scope.socialAccountId }, orderBy: { createdAt: "asc" } });
  const inherited = !row && scope.socialAccountId ? await prisma.businessProfile.findFirst({ where: { organizationId: access.organizationId, socialAccountId: null }, orderBy: { createdAt: "asc" } }) : null;
  return NextResponse.json({ profile: view((row ?? inherited) as Record<string, unknown> | null), own: Boolean(row) });
}

export async function PUT(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Invalid request");
  const scope = await resolveScope(access.organizationId, b.scope);
  if (!scope) return fail("Unknown page or number", 404);
  const data: Record<string, unknown> = {};
  for (const [k, max] of TEXT_FIELDS) if (k in b) data[k] = textOrNull(b[k], max);
  for (const k of ["deliveryChargeInside", "deliveryChargeOutside"]) {
    if (k in b) {
      const v = moneyOrNull(b[k]);
      if (v === false) return fail("Delivery charges must be numbers");
      data[k] = v;
    }
  }
  if ("useEmoji" in b) data.useEmoji = b.useEmoji === true;
  const existing = await prisma.businessProfile.findFirst({ where: { organizationId: access.organizationId, socialAccountId: scope.socialAccountId }, orderBy: { createdAt: "asc" } });
  const saved = existing
    ? await prisma.businessProfile.update({ where: { id: existing.id }, data: data as Prisma.BusinessProfileUpdateInput })
    : await prisma.businessProfile.create({ data: { ...(data as object), organizationId: access.organizationId, socialAccountId: scope.socialAccountId } as Prisma.BusinessProfileUncheckedCreateInput });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_BUSINESS_PROFILE_UPDATED", entityType: "BusinessProfile", entityId: saved.id, details: { scope: scope.socialAccountId ?? "org", fields: Object.keys(data) } } }).catch(() => null);
  return NextResponse.json({ profile: view(saved as unknown as Record<string, unknown>), own: true });
}

export async function DELETE(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const scope = await resolveScope(access.organizationId, req.nextUrl.searchParams.get("scope"));
  if (!scope?.socialAccountId) return fail("Choose a page or number");
  await prisma.businessProfile.deleteMany({ where: { organizationId: access.organizationId, socialAccountId: scope.socialAccountId } });
  return NextResponse.json({ ok: true });
}
