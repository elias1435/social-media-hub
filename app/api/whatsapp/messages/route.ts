import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Conversation = {
  contactWaId: string;
  contactName: string | null;
  lastBody: string | null;
  lastAt: string;
  lastInboundAt: string | null;
};

// GET ?accountId=X            -> conversation list for a number
// GET ?accountId=X&contact=Y  -> messages in one conversation (oldest first)
export async function GET(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await hasOrgPermission(userId, organizationId, "whatsapp.messages.view"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const accountId = req.nextUrl.searchParams.get("accountId") ?? "";
  const contact = req.nextUrl.searchParams.get("contact");
  const account = await prisma.socialAccount.findFirst({
    where: { id: accountId, organizationId, platform: "WHATSAPP" },
    select: { id: true },
  });
  if (!account) return NextResponse.json({ error: "Number not found" }, { status: 404 });

  if (contact) {
    const rows = await prisma.whatsAppMessage.findMany({
      where: { socialAccountId: account.id, contactWaId: contact },
      orderBy: { timestamp: "desc" },
      take: 200,
    });
    return NextResponse.json({
      messages: rows.reverse().map((r) => ({
        id: r.id,
        direction: r.direction,
        body: r.body,
        type: r.type,
        status: r.status,
        timestamp: r.timestamp.toISOString(),
      })),
    });
  }

  const rows = await prisma.whatsAppMessage.findMany({
    where: { socialAccountId: account.id },
    orderBy: { timestamp: "desc" },
    take: 1000,
    select: { contactWaId: true, contactName: true, body: true, type: true, direction: true, timestamp: true },
  });

  const map = new Map<string, Conversation>();
  for (const r of rows) {
    let c = map.get(r.contactWaId);
    if (!c) {
      c = {
        contactWaId: r.contactWaId,
        contactName: r.contactName,
        lastBody: r.body ?? "[" + r.type + "]",
        lastAt: r.timestamp.toISOString(),
        lastInboundAt: null,
      };
      map.set(r.contactWaId, c);
    }
    if (!c.contactName && r.contactName) c.contactName = r.contactName;
    if (!c.lastInboundAt && r.direction === "INBOUND") c.lastInboundAt = r.timestamp.toISOString();
  }

  return NextResponse.json({ conversations: [...map.values()] });
}
