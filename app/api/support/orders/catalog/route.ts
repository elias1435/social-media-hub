import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?account=…: active catalog items (name + price) for the "Add order" form, for people who manage orders.
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const account = req.nextUrl.searchParams.get("account");
  const items = await prisma.catalogItem.findMany({
    where: { organizationId: access.organizationId, active: true, ...(account ? { OR: [{ socialAccountId: null }, { socialAccountId: account }] } : {}) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    take: 500,
    select: { id: true, name: true, price: true },
  });
  return NextResponse.json({ items: items.map((i) => ({ id: i.id, name: i.name, price: Number(i.price) })) });
}
