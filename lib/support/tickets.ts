import "server-only";
import type { Prisma, TicketStatus, TicketUrgency } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notifySupportTeam } from "@/lib/support/notify";
import { notifyWorkspaceUser } from "@/lib/notifications";

// Tickets (brief §4.5): created by the AI on handoff / unknown photo / order changes, or by staff.

export const TICKET_REASONS = ["HUMAN_REQUEST", "COMPLAINT", "REFUND", "CANCELLATION", "PAYMENT", "AI_UNANSWERED", "UNKNOWN_IMAGE", "ORDER_CHANGE", "OTHER"] as const;
export type TicketReason = (typeof TICKET_REASONS)[number];
export const TICKET_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const satisfies readonly TicketStatus[];
export const TICKET_URGENCIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const satisfies readonly TicketUrgency[];

export const isTicketReason = (v: unknown): v is TicketReason => typeof v === "string" && (TICKET_REASONS as readonly string[]).includes(v);
export const isTicketStatus = (v: unknown): v is TicketStatus => typeof v === "string" && (TICKET_STATUSES as readonly string[]).includes(v);
export const isTicketUrgency = (v: unknown): v is TicketUrgency => typeof v === "string" && (TICKET_URGENCIES as readonly string[]).includes(v);

/** Default urgency per reason: money and complaints first. */
export function defaultUrgency(reason: TicketReason): TicketUrgency {
  if (reason === "COMPLAINT" || reason === "REFUND") return "HIGH";
  if (reason === "PAYMENT" || reason === "CANCELLATION" || reason === "ORDER_CHANGE") return "NORMAL";
  return "NORMAL";
}

export const REASON_TITLES: Record<TicketReason, string> = {
  HUMAN_REQUEST: "Customer asked for a person",
  COMPLAINT: "Complaint",
  REFUND: "Refund request",
  CANCELLATION: "Cancellation request",
  PAYMENT: "Payment question",
  AI_UNANSWERED: "AI could not answer",
  UNKNOWN_IMAGE: "Photo the AI does not know",
  ORDER_CHANGE: "Order change request",
  OTHER: "Needs the team",
};

export type CreateTicketInput = {
  organizationId: string;
  conversationId?: string | null;
  orderId?: string | null;
  reason: TicketReason;
  urgency?: TicketUrgency;
  title?: string;
  details?: string | null;
  assignedToId?: string | null;
  createdBy: "AI" | "STAFF" | "SYSTEM";
  createdById?: string | null;
  /** The caller already told the team (e.g. the AI pause notice): only urgent tickets notify again. */
  quiet?: boolean;
};

/**
 * Creates a ticket. An AI/system ticket for a conversation that already has an open ticket with the same reason
 * adds to that one instead of opening a duplicate.
 */
export async function createTicket(input: CreateTicketInput) {
  const urgency = input.urgency ?? defaultUrgency(input.reason);
  const details = input.details?.trim().slice(0, 4000) || null;
  if (input.createdBy !== "STAFF" && input.conversationId) {
    const open = await prisma.ticket.findFirst({ where: { conversationId: input.conversationId, reason: input.reason, status: { in: ["OPEN", "IN_PROGRESS"] } }, orderBy: { createdAt: "desc" } });
    if (open) {
      const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
      const merged = [open.details, details ? `[${stamp}] ${details}` : null].filter(Boolean).join("\n").slice(-4000);
      return prisma.ticket.update({ where: { id: open.id }, data: { details: merged, urgency: rank(urgency) > rank(open.urgency) ? urgency : undefined } });
    }
  }
  const conv = input.conversationId ? await prisma.supportConversation.findUnique({ where: { id: input.conversationId }, select: { id: true, organizationId: true, assignedToId: true, contactName: true } }) : null;
  const ticket = await prisma.ticket.create({
    data: {
      organizationId: input.organizationId,
      conversationId: conv?.id ?? null,
      orderId: input.orderId ?? null,
      reason: input.reason,
      urgency,
      title: (input.title?.trim() || REASON_TITLES[input.reason]).slice(0, 190),
      details,
      assignedToId: input.assignedToId ?? conv?.assignedToId ?? null,
      createdBy: input.createdBy,
      createdById: input.createdById ?? null,
    },
  });
  const urgent = urgency === "HIGH" || urgency === "URGENT";
  if (!input.quiet || urgent) {
    const title = (urgent ? "Urgent ticket: " : "New ticket: ") + ticket.title;
    if (conv) await notifySupportTeam(conv, title, details?.slice(0, 160) || "Open the conversation to help the customer.").catch(() => null);
    else if (ticket.assignedToId) await notifyWorkspaceUser({ organizationId: input.organizationId, userId: ticket.assignedToId, title, description: details?.slice(0, 160) || "", href: "/support/inbox?tab=tickets" }).catch(() => null);
  }
  return ticket;
}

function rank(u: TicketUrgency) {
  return TICKET_URGENCIES.indexOf(u);
}

export function serializeTicket(t: Prisma.TicketGetPayload<{ include: { assignedTo: { select: { id: true; name: true; email: true } }; conversation: { select: { contactName: true; contactPhone: true; externalThreadId: true; channel: true } }; order: { select: { ref: true } } } }>) {
  return {
    id: t.id,
    reason: t.reason,
    urgency: t.urgency,
    status: t.status,
    title: t.title,
    details: t.details,
    conversationId: t.conversationId,
    orderId: t.orderId,
    orderRef: t.order?.ref ?? null,
    customer: t.conversation ? t.conversation.contactName || t.conversation.contactPhone || (t.conversation.channel === "WHATSAPP" ? "+" + t.conversation.externalThreadId : "Customer") : null,
    channel: t.conversation?.channel ?? null,
    assignedTo: t.assignedTo ? { id: t.assignedTo.id, name: t.assignedTo.name || t.assignedTo.email } : null,
    createdBy: t.createdBy,
    resolvedAt: t.resolvedAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export const ticketInclude = {
  assignedTo: { select: { id: true, name: true, email: true } },
  conversation: { select: { contactName: true, contactPhone: true, externalThreadId: true, channel: true } },
  order: { select: { ref: true } },
} as const;

export type SerializedTicket = ReturnType<typeof serializeTicket>;
