import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS, visibleConversationWhere } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { createTicket, isTicketReason, isTicketStatus, isTicketUrgency, serializeTicket, ticketInclude } from "@/lib/support/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?status=open|all|OPEN|IN_PROGRESS|RESOLVED|CLOSED&conversationId&mine=1
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const p = req.nextUrl.searchParams;
  const where: Prisma.TicketWhereInput = { organizationId: access.organizationId };
  const status = p.get("status") ?? "open";
  if (status === "open") where.status = { in: ["OPEN", "IN_PROGRESS"] };
  else if (isTicketStatus(status)) where.status = status;
  const conversationId = p.get("conversationId");
  if (conversationId) where.conversationId = conversationId;
  if (p.get("mine") === "1") where.assignedToId = access.userId;
  // Agents who see only their own chats see only tickets of those chats (or of no chat).
  if (!access.seesAll) where.AND = [{ OR: [{ conversationId: null }, { conversation: visibleConversationWhere(access) }] }];
  const [rows, openCount] = await Promise.all([
    prisma.ticket.findMany({ where, include: ticketInclude, orderBy: [{ createdAt: "desc" }], take: 200 }),
    prisma.ticket.count({ where: { ...where, status: { in: ["OPEN", "IN_PROGRESS"] } } }),
  ]);
  const order = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 } as const;
  const open = (s: string) => (s === "OPEN" || s === "IN_PROGRESS" ? 0 : 1);
  rows.sort((a, b) => open(a.status) - open(b.status) || order[a.urgency] - order[b.urgency] || b.createdAt.getTime() - a.createdAt.getTime());
  return NextResponse.json({ tickets: rows.map(serializeTicket), openCount });
}

// POST { conversationId?, orderId?, reason, urgency?, title?, details?, assignedToId? }
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Invalid request");
  const reason = isTicketReason(body.reason) ? body.reason : "OTHER";
  const conversationId = typeof body.conversationId === "string" && body.conversationId ? body.conversationId : null;
  if (conversationId && !(await prisma.supportConversation.count({ where: { id: conversationId, organizationId: access.organizationId } }))) return fail("Conversation not found", 404);
  const orderId = typeof body.orderId === "string" && body.orderId ? body.orderId : null;
  if (orderId && !(await prisma.supportOrder.count({ where: { id: orderId, organizationId: access.organizationId } }))) return fail("Order not found", 404);
  const assignedToId = typeof body.assignedToId === "string" && body.assignedToId ? body.assignedToId : null;
  if (assignedToId && !(await prisma.membership.count({ where: { organizationId: access.organizationId, userId: assignedToId } }))) return fail("That person is not in this workspace");
  const title = typeof body.title === "string" ? body.title : undefined;
  if (title !== undefined && !title.trim() && reason === "OTHER") return fail("Give the ticket a title");
  const ticket = await createTicket({
    organizationId: access.organizationId,
    conversationId,
    orderId,
    reason,
    urgency: isTicketUrgency(body.urgency) ? body.urgency : undefined,
    title,
    details: typeof body.details === "string" ? body.details : null,
    assignedToId,
    createdBy: "STAFF",
    createdById: access.userId,
  });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_TICKET_CREATED", entityType: "Ticket", entityId: ticket.id, details: { reason } } }).catch(() => null);
  const full = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: ticketInclude });
  return NextResponse.json({ ticket: serializeTicket(full) }, { status: 201 });
}
