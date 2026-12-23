import type { Channel } from "@/components/support/inbox/types";

export type OrderItem = { id: string; catalogItemId: string | null; name: string; unitPrice: number; quantity: number; lineTotal: number };

export type Order = {
  id: string;
  ref: string;
  status: string;
  channel: Channel | null;
  conversationId: string | null;
  customerName: string | null;
  phone: string | null;
  address: string | null;
  fields: Record<string, string>;
  deliveryZone: string | null;
  subtotal: number;
  deliveryCharge: number;
  total: number;
  note: string | null;
  createdBy: string;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
};

export type Ticket = {
  id: string;
  reason: string;
  urgency: string;
  status: string;
  title: string;
  details: string | null;
  conversationId: string | null;
  orderId: string | null;
  orderRef: string | null;
  customer: string | null;
  channel: Channel | null;
  assignedTo: { id: string; name: string } | null;
  createdBy: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export const taka = (n: number) => "৳" + (Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
