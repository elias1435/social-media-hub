import "server-only";
import type { Prisma } from "@prisma/client";
import { isOrderStatus, rangeFor } from "@/lib/support/orders";

/** Shared filter for the orders list and its CSV export. */
export function orderWhere(organizationId: string, params: URLSearchParams, timezone: string): Prisma.SupportOrderWhereInput {
  const where: Prisma.SupportOrderWhereInput = { organizationId };
  const range = rangeFor(params.get("range"), params.get("from"), params.get("to"), timezone);
  if (range.gte || range.lt) where.createdAt = range;
  const status = params.get("status");
  if (isOrderStatus(status)) where.status = status;
  else if (status === "orders") where.status = { not: "LEAD" };
  const conversationId = params.get("conversationId");
  if (conversationId) where.conversationId = conversationId;
  const q = params.get("q")?.trim().slice(0, 80);
  if (q) where.OR = [{ ref: { contains: q } }, { phone: { contains: q.replace(/[^\d]/g, "") || q } }, { customerName: { contains: q } }];
  return where;
}
