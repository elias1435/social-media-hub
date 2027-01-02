import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { resolveScope } from "@/lib/support/ai-scope";
import { parseCatalogInput, serializeItem } from "@/lib/support/catalog";
import { missingCatalogMedia } from "@/lib/support/catalog-media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/support/catalog/[id]">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const existing = await prisma.catalogItem.findFirst({ where: { id, organizationId: access.organizationId }, select: { id: true } });
  if (!existing) return fail("Not found", 404);
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Invalid request");
  const parsed = parseCatalogInput(b, true);
  if ("error" in parsed) return fail(parsed.error);
  if (await missingCatalogMedia(access.organizationId, [parsed.data])) return fail("An uploaded photo or video is no longer available. Remove it and upload it again.");
  if ("socialAccountId" in b) {
    const scope = await resolveScope(access.organizationId, b.socialAccountId);
    if (!scope) return fail("Unknown page or number", 404);
    parsed.data.socialAccountId = scope.socialAccountId;
  }
  const item = await prisma.catalogItem.update({ where: { id }, data: parsed.data });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_CATALOG_ITEM_UPDATED", entityType: "CatalogItem", entityId: id, details: { name: item.name, fields: Object.keys(parsed.data) } } }).catch(() => null);
  return NextResponse.json({ item: serializeItem(item) });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/support/catalog/[id]">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const existing = await prisma.catalogItem.findFirst({ where: { id, organizationId: access.organizationId }, select: { name: true } });
  if (!existing) return fail("Not found", 404);
  await prisma.catalogItem.delete({ where: { id } });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_CATALOG_ITEM_DELETED", entityType: "CatalogItem", entityId: id, details: { name: existing.name } } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
