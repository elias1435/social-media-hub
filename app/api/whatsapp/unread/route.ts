import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lightweight poll used by the sidebar badge: unread inbound count + the newest inbound message (for the beep).
export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return NextResponse.json({ total: 0 }, { status: 401 });
  if (!(await hasOrgPermission(userId, organizationId, "whatsapp.messages.view"))) {
    return NextResponse.json({ total: 0 }, { status: 403 });
  }

  const [groups, latest] = await Promise.all([
    prisma.whatsAppMessage.groupBy({
      by: ["socialAccountId"],
      where: { organizationId, direction: "INBOUND", readAt: null },
      _count: { _all: true },
    }),
    prisma.whatsAppMessage.findFirst({
      where: { organizationId, direction: "INBOUND" },
      orderBy: { createdAt: "desc" },
      select: { id: true, contactName: true, contactWaId: true, body: true, type: true, socialAccountId: true },
    }),
  ]);

  const byAccount: Record<string, number> = {};
  let total = 0;
  for (const g of groups) {
    byAccount[g.socialAccountId] = g._count._all;
    total += g._count._all;
  }

  return NextResponse.json({
    total,
    byAccount,
    latest: latest
      ? {
          id: latest.id,
          contactName: latest.contactName,
          contactWaId: latest.contactWaId,
          body: latest.body ?? "[" + latest.type + "]",
          accountId: latest.socialAccountId,
        }
      : null,
  });
}
