import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE, TICKET_URGENCY_LABEL, TICKET_URGENCY_TONE } from "@/lib/support/order-strings";

export const ORDER_STATUS_LIST = ["LEAD", "PENDING", "PROCESSING", "BOOKED", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELLED", "REFUNDED"] as const;

export function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${ORDER_STATUS_TONE[status] ?? ORDER_STATUS_TONE.LEAD}`}>{ORDER_STATUS_LABEL[status] ?? status}</span>;
}

export function UrgencyBadge({ urgency }: { urgency: string }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${TICKET_URGENCY_TONE[urgency] ?? TICKET_URGENCY_TONE.NORMAL}`}>{TICKET_URGENCY_LABEL[urgency] ?? urgency}</span>;
}
