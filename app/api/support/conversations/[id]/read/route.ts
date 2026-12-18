import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findVisibleConversation, getSupportAccess } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";

export async function POST(_req: NextRequest, ctx: RouteContext<"/api/support/conversations/[id]/read">) {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const conv = await findVisibleConversation(access, id);
  if (!conv) return fail("Conversation not found", 404);
  if (conv.unreadCount > 0) await prisma.supportConversation.update({ where: { id }, data: { unreadCount: 0 } });
  // Keep the legacy WhatsApp unread badge in sync.
  if (conv.channel === "WHATSAPP") {
    await prisma.whatsAppMessage.updateMany({
      where: { organizationId: access.organizationId, socialAccountId: conv.socialAccountId, contactWaId: conv.externalThreadId, direction: "INBOUND", readAt: null },
      data: { readAt: new Date() },
    });
  }
  return NextResponse.json({ ok: true });
}
