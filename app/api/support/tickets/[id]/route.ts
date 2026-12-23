import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS, visibleConversationWhere } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { isTicketStatus, isTicketUrgency, serializeTicket, ticketInclude } from "@/lib/support/tickets";
import { notifyWorkspaceUser } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// PATCH { status?, urgency?, assignedToId?, details? }
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/support/tickets/[id]">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const where: Prisma.TicketWhereInput = { id, organizationId: access.organizationId };
  if (!access.seesAll) where.OR = [{ conversationId: null }, { conversation: visibleConversationWhere(access) }];
  const ticket = await prisma.ticket.findFirst({ where });
  if (!ticket) return fail("Ticket not found", 404);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Invalid request");
  const data: Prisma.TicketUpdateInput = {};
  if ("status" in body) {
    if (!isTicketStatus(body.status)) return fail("Invalid status");
    data.status = body.status;
    data.resolvedAt = body.status === "RESOLVED" || body.status === "CLOSED" ? new Date() : null;
  }
  if ("urgency" in body) {
    if (!isTicketUrgency(body.urgency)) return fail("Invalid urgency");
    data.urgency = body.urgency;
  }
  let newAssignee: string | null = null;
  if ("assignedToId" in body) {
    const a = typeof body.assignedToId === "string" && body.assignedToId ? body.assignedToId : null;
    if (a && !(await prisma.membership.count({ where: { organizationId: access.organizationId, userId: a } }))) return fail("That person is not in this workspace");
    data.assignedTo = a ? { connect: { id: a } } : { disconnect: true };
    if (a && a !== ticket.assignedToId && a !== access.userId) newAssignee = a;
  }
  if ("details" in body) data.details = typeof body.details === "string" ? body.details.trim().slice(0, 4000) || null : null;
  if (!Object.keys(data).length) return fail("Nothing to change");
  const saved = await prisma.ticket.update({ where: { id }, data, include: ticketInclude });
  if (newAssignee) {
    await notifyWorkspaceUser({ organizationId: access.organizationId, userId: newAssignee, title: "Ticket assigned to you", description: saved.title, href: saved.conversationId ? "/support/inbox?tab=tickets&c=" + encodeURIComponent(saved.conversationId) : "/support/inbox?tab=tickets" }).catch(() => null);
  }
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_TICKET_UPDATED", entityType: "Ticket", entityId: id, details: { fields: Object.keys(body) } } }).catch(() => null);
  return NextResponse.json({ ticket: serializeTicket(saved) });
}
