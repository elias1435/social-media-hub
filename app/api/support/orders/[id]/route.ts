import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { addOrderEvent, isOrderStatus, normalizeBdPhone, serializeOrder } from "@/lib/support/orders";
import { serializeTicket, ticketInclude } from "@/lib/support/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function load(id: string, organizationId: string) {
  return prisma.supportOrder.findFirst({ where: { id, organizationId }, include: { items: true, conversation: { select: { contactName: true, externalThreadId: true } } } });
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/support/orders/[id]">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const order = await load(id, access.organizationId);
  if (!order) return fail("Order not found", 404);
  const [events, tickets] = await Promise.all([
    prisma.supportOrderEvent.findMany({ where: { orderId: id }, orderBy: { createdAt: "asc" }, take: 200 }),
    prisma.ticket.findMany({ where: { orderId: id }, include: ticketInclude, orderBy: { createdAt: "desc" } }),
  ]);
  const userIds = [...new Set(events.map((e) => e.actorUserId).filter((x): x is string => Boolean(x)))];
  const users = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } }) : [];
  return NextResponse.json({
    order: serializeOrder(order),
    events: events.map((e) => ({ id: e.id, actor: e.actorType === "STAFF" ? users.find((u) => u.id === e.actorUserId)?.name || users.find((u) => u.id === e.actorUserId)?.email || "Staff" : e.actorType === "AI" ? "AI" : "System", action: e.action, details: e.details, createdAt: e.createdAt.toISOString() })),
    tickets: tickets.map(serializeTicket),
  });
}

// PATCH { status?, customerName?, phone?, address?, note? }
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/support/orders/[id]">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const order = await load(id, access.organizationId);
  if (!order) return fail("Order not found", 404);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Invalid request");
  const data: Prisma.SupportOrderUpdateInput = {};
  const changed: string[] = [];
  if ("status" in body) {
    if (!isOrderStatus(body.status)) return fail("Invalid status");
    if (body.status !== order.status) {
      if (order.status === "LEAD" && body.status !== "CANCELLED" && (!order.phone || !order.address || !order.total)) return fail("Fill in the phone, address and items before confirming this lead");
      data.status = body.status;
      if (order.status === "LEAD" && body.status !== "CANCELLED") data.confirmedAt = new Date();
    }
  }
  if ("customerName" in body) {
    data.customerName = typeof body.customerName === "string" ? body.customerName.trim().slice(0, 120) || null : null;
    changed.push("customerName");
  }
  if ("phone" in body) {
    const raw = typeof body.phone === "string" ? body.phone.trim() : "";
    const phone = raw ? normalizeBdPhone(raw) : null;
    if (raw && !phone) return fail("Enter a valid Bangladesh mobile number (01XXXXXXXXX)");
    data.phone = phone;
    changed.push("phone");
  }
  if ("address" in body) {
    data.address = typeof body.address === "string" ? body.address.trim().slice(0, 1000) || null : null;
    changed.push("address");
  }
  if ("note" in body) {
    data.note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) || null : null;
    changed.push("note");
  }
  if (!Object.keys(data).length) return fail("Nothing to change");
  await prisma.supportOrder.update({ where: { id }, data });
  const actor = { type: "STAFF" as const, userId: access.userId };
  if (data.status) await addOrderEvent(id, actor, "STATUS_CHANGED", { from: order.status, to: data.status });
  if (changed.length) await addOrderEvent(id, actor, "DETAILS_UPDATED", { fields: changed });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_ORDER_UPDATED", entityType: "SupportOrder", entityId: id, details: { ref: order.ref, ...(data.status ? { status: data.status } : {}), fields: changed } } }).catch(() => null);
  const fresh = await load(id, access.organizationId);
  return NextResponse.json({ order: fresh ? serializeOrder(fresh) : null });
}
