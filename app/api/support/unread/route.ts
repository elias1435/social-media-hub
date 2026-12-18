import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, visibleConversationWhere } from "@/lib/support/permissions";
import { forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Sidebar badge: unread conversations visible to this user, plus the newest one for the chime.
export async function GET() {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const where = { AND: [visibleConversationWhere(access), { unreadCount: { gt: 0 } }] };
  const [total, latest] = await Promise.all([
    prisma.supportConversation.count({ where }),
    prisma.supportConversation.findFirst({ where, orderBy: { lastInboundAt: "desc" }, select: { id: true, contactName: true, channel: true, lastMessagePreview: true, lastInboundAt: true } }),
  ]);
  return NextResponse.json({
    total,
    latest: latest ? { id: latest.id, key: latest.id + ":" + (latest.lastInboundAt?.getTime() ?? 0), contactName: latest.contactName, channel: latest.channel, preview: latest.lastMessagePreview } : null,
  });
}
