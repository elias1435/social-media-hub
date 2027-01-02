import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { resolveScope } from "@/lib/support/ai-scope";
import { csvToRecords, MAX_CATALOG_ITEMS, parseCatalogInput } from "@/lib/support/catalog";
import { missingCatalogMedia } from "@/lib/support/catalog-media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CSV_BYTES = 1024 * 1024;

// POST { csv, socialAccountId?, dryRun? } — columns: name, price, old price, details, images (| separated), link, stock, active, sort order
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  if (typeof b?.csv !== "string" || !b.csv.trim()) return fail("Paste or choose a CSV file");
  if (Buffer.byteLength(b.csv) > MAX_CSV_BYTES) return fail("The CSV is larger than 1 MB");
  const scope = await resolveScope(access.organizationId, b.socialAccountId);
  if (!scope) return fail("Unknown page or number", 404);
  const { records, unknownHeaders } = csvToRecords(b.csv);
  if (!records.length) return fail("No rows found. The first row must be the column names (name, price, …).");
  const existing = await prisma.catalogItem.count({ where: { organizationId: access.organizationId } });
  if (existing + records.length > MAX_CATALOG_ITEMS) return fail(`The catalog is limited to ${MAX_CATALOG_ITEMS} items`);
  const errors: { row: number; error: string }[] = [];
  const rows: Prisma.CatalogItemCreateManyInput[] = [];
  records.forEach((rec, i) => {
    const parsed = parseCatalogInput(rec);
    if ("error" in parsed) errors.push({ row: i + 2, error: parsed.error });
    else rows.push({ ...(parsed.data as object), organizationId: access.organizationId, socialAccountId: scope.socialAccountId } as Prisma.CatalogItemCreateManyInput);
  });
  if (await missingCatalogMedia(access.organizationId, rows)) return fail("An uploaded photo in the images column no longer exists. Use an https:// link instead.");
  if (b.dryRun === true || errors.length) return NextResponse.json({ ok: !errors.length, valid: rows.length, errors: errors.slice(0, 50), unknownHeaders, imported: 0 }, { status: errors.length ? 400 : 200 });
  await prisma.catalogItem.createMany({ data: rows });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_CATALOG_IMPORTED", entityType: "CatalogItem", entityId: scope.socialAccountId ?? "org", details: { rows: rows.length } } }).catch(() => null);
  return NextResponse.json({ ok: true, imported: rows.length, unknownHeaders });
}
