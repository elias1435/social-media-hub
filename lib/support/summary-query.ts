import "server-only";
import type { Prisma } from "@prisma/client";
import { visibleConversationWhere, type SupportAccess } from "@/lib/support/permissions";
import { rangeFor } from "@/lib/support/orders";

/** Shared filter for the summaries list and its CSV export (only chats this user may see). */
export function summaryWhere(access: SupportAccess, params: URLSearchParams, timezone: string): Prisma.ChatSummaryWhereInput {
  const where: Prisma.ChatSummaryWhereInput = { organizationId: access.organizationId, conversation: visibleConversationWhere(access) };
  const range = rangeFor(params.get("range"), params.get("from"), params.get("to"), timezone);
  if (range.gte || range.lt) where.createdAt = range;
  const q = params.get("q")?.trim().slice(0, 80);
  if (q) where.OR = [{ body: { contains: q } }, { conversation: { contactName: { contains: q } } }, { conversation: { contactPhone: { contains: q } } }];
  return where;
}
