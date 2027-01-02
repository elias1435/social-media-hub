import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { resolveScope } from "@/lib/support/ai-scope";
import { MAX_CATALOG_ITEMS, parseCatalogInput, serializeItem } from "@/lib/support/catalog";
import { missingCatalogMedia } from "@/lib/support/catalog-media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?q=&account=all|org|<id>
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const account = req.nextUrl.searchParams.get("account") ?? "all";
  const where: Prisma.CatalogItemWhereInput = { organizationId: access.organizationId };
  if (account === "org") where.socialAccountId = null;
  else if (account !== "all") where.OR = [{ socialAccountId: null }, { socialAccountId: account }];
  if (q) where.AND = [{ OR: [{ name: { contains: q } }, { details: { contains: q } }] }];
  const [items, total] = await Promise.all([
    prisma.catalogItem.findMany({ where, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 500 }),
    prisma.catalogItem.count({ where: { organizationId: access.organizationId } }),
  ]);
  return NextResponse.json({ items: items.map(serializeItem), total });
}

export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Invalid request");
  const scope = await resolveScope(access.organizationId, b.socialAccountId);
  if (!scope) return fail("Unknown page or number", 404);
  if ((await prisma.catalogItem.count({ where: { organizationId: access.organizationId } })) >= MAX_CATALOG_ITEMS) return fail(`The catalog is limited to ${MAX_CATALOG_ITEMS} items`);
  const parsed = parseCatalogInput(b);
  if ("error" in parsed) return fail(parsed.error);
  if (await missingCatalogMedia(access.organizationId, [parsed.data])) return fail("An uploaded photo or video is no longer available. Remove it and upload it again.");
  const item = await prisma.catalogItem.create({ data: { ...(parsed.data as object), organizationId: access.organizationId, socialAccountId: scope.socialAccountId } as Prisma.CatalogItemUncheckedCreateInput });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_CATALOG_ITEM_CREATED", entityType: "CatalogItem", entityId: item.id, details: { name: item.name } } }).catch(() => null);
  return NextResponse.json({ item: serializeItem(item) }, { status: 201 });
}
