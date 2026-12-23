import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { loadAiConfig } from "@/lib/support/ai-config";
import { orderWhere } from "@/lib/support/order-query";
import { createOrder, deliveryChargeFor, MAX_ORDER_QUANTITY, normalizeBdPhone, ORDER_STATUSES, quoteCatalogItems, serializeOrder, totals, type QuoteLine, type Zone } from "@/lib/support/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE = 50;

async function timezoneOf(organizationId: string) {
  return (await prisma.organizationSetting.findUnique({ where: { organizationId }, select: { timezone: true } }))?.timezone || "Asia/Dhaka";
}

// GET ?range=today|yesterday|3d|7d|30d|custom&from&to&status&q&conversationId&page
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const params = req.nextUrl.searchParams;
  const where = orderWhere(access.organizationId, params, await timezoneOf(access.organizationId));
  const page = Math.max(1, Math.min(200, Number(params.get("page")) || 1));
  const statusless = { ...where };
  delete statusless.status;
  const [rows, total, byStatus, sales] = await Promise.all([
    prisma.supportOrder.findMany({ where, include: { items: true, conversation: { select: { contactName: true, externalThreadId: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
    prisma.supportOrder.count({ where }),
    prisma.supportOrder.groupBy({ by: ["status"], where: statusless, _count: { _all: true } }),
    prisma.supportOrder.aggregate({ where: { ...statusless, status: { notIn: ["LEAD", "CANCELLED", "REFUNDED"] } }, _sum: { total: true }, _count: { _all: true } }),
  ]);
  const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, byStatus.find((b) => b.status === s)?._count._all ?? 0]));
  return NextResponse.json({ orders: rows.map(serializeOrder), total, page, pageSize: PAGE, counts, sales: { orders: sales._count._all, amount: Number(sales._sum.total ?? 0) } });
}

// POST { conversationId?, customerName, phone, address, zone, items: [{ catalogItemId, quantity } | { name, unitPrice, quantity }], deliveryCharge?, status?: LEAD|PENDING, note? }
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Invalid request");
  const conversation = typeof body.conversationId === "string" && body.conversationId
    ? await prisma.supportConversation.findFirst({ where: { id: body.conversationId, organizationId: access.organizationId }, select: { id: true, socialAccountId: true, channel: true, assignedToId: true, contactName: true } })
    : null;
  if (body.conversationId && !conversation) return fail("Conversation not found", 404);

  const customerName = typeof body.customerName === "string" ? body.customerName.trim().slice(0, 120) || null : null;
  const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
  const phone = rawPhone ? normalizeBdPhone(rawPhone) : null;
  if (rawPhone && !phone) return fail("Enter a valid Bangladesh mobile number (01XXXXXXXXX)");
  const address = typeof body.address === "string" ? body.address.trim().slice(0, 1000) || null : null;
  const zone: Zone | null = body.zone === "INSIDE" || body.zone === "OUTSIDE" ? body.zone : null;
  const status = body.status === "LEAD" ? "LEAD" : "PENDING";
  if (status === "PENDING" && (!phone || !address)) return fail("An order needs a phone number and an address");

  const items = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
  const catalogWanted = items.filter((i: Record<string, unknown>) => typeof i?.catalogItemId === "string").map((i: Record<string, unknown>) => ({ id: String(i.catalogItemId), quantity: Number(i.quantity) || 1 }));
  const { profile } = await loadAiConfig(access.organizationId, conversation?.socialAccountId ?? null);
  const quote = await quoteCatalogItems({ organizationId: access.organizationId, socialAccountId: conversation?.socialAccountId ?? null }, catalogWanted, profile, zone);
  if (quote.missing.length) return fail("Some catalog items were not found (inactive or deleted)");
  const manual: QuoteLine[] = [];
  for (const i of items) {
    if (typeof i?.catalogItemId === "string") continue;
    const name = typeof i?.name === "string" ? i.name.trim().slice(0, 190) : "";
    const unitPrice = Number(i?.unitPrice);
    const quantity = Math.max(1, Math.min(MAX_ORDER_QUANTITY, Math.floor(Number(i?.quantity) || 1)));
    if (!name || !Number.isFinite(unitPrice) || unitPrice < 0) return fail("Each manual item needs a name and a price");
    manual.push({ catalogItemId: null, name, unitPrice, quantity, lineTotal: Math.round(unitPrice * quantity * 100) / 100 });
  }
  const lines = [...quote.lines, ...manual];
  if (status === "PENDING" && !lines.length) return fail("Add at least one item");
  const typedCharge = body.deliveryCharge === "" || body.deliveryCharge == null ? null : Number(body.deliveryCharge);
  if (typedCharge != null && (!Number.isFinite(typedCharge) || typedCharge < 0)) return fail("Invalid delivery charge");
  const charge = typedCharge ?? deliveryChargeFor(profile, zone) ?? 0;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) || null : null;

  const order = await createOrder({ organizationId: access.organizationId, conversation, quote: totals(lines, charge), zone, customerName, phone, address, note, status, actor: { type: "STAFF", userId: access.userId } });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_ORDER_CREATED", entityType: "SupportOrder", entityId: order.id, details: { ref: order.ref, status } } }).catch(() => null);
  const full = await prisma.supportOrder.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
  return NextResponse.json({ order: serializeOrder(full) }, { status: 201 });
}
