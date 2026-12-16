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
  unread: number;
};

async function resolveAccount(accountId: string) {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return { error: "Unauthorized", status: 401 } as const;
  if (!(await hasOrgPermission(userId, organizationId, "whatsapp.messages.view"))) {
    return { error: "Forbidden", status: 403 } as const;
  }
  const account = await prisma.socialAccount.findFirst({
    where: { id: accountId, organizationId, platform: "WHATSAPP" },
    select: { id: true },
  });
  if (!account) return { error: "Number not found", status: 404 } as const;
  return { accountId: account.id } as const;
}

// GET ?accountId=X            -> conversation list for a number (with unread counts)
// GET ?accountId=X&contact=Y  -> messages in one conversation (oldest first)
export async function GET(req: NextRequest) {
  const r = await resolveAccount(req.nextUrl.searchParams.get("accountId") ?? "");
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const contact = req.nextUrl.searchParams.get("contact");

  if (contact) {
    const rows = await prisma.whatsAppMessage.findMany({
      where: { socialAccountId: r.accountId, contactWaId: contact },
      orderBy: { timestamp: "desc" },
      take: 200,
    });
    return NextResponse.json({
      messages: rows.reverse().map((m) => ({
        id: m.id,
        direction: m.direction,
        body: m.body,
        type: m.type,
        status: m.status,
        timestamp: m.timestamp.toISOString(),
      })),
    });
  }

  const rows = await prisma.whatsAppMessage.findMany({
    where: { socialAccountId: r.accountId },
    orderBy: { timestamp: "desc" },
    take: 1000,
    select: { contactWaId: true, contactName: true, body: true, type: true, direction: true, timestamp: true, readAt: true },
  });

  const map = new Map<string, Conversation>();
  for (const m of rows) {
    let c = map.get(m.contactWaId);
    if (!c) {
      c = {
        contactWaId: m.contactWaId,
        contactName: m.contactName,
        lastBody: m.body ?? "[" + m.type + "]",
        lastAt: m.timestamp.toISOString(),
        lastInboundAt: null,
        unread: 0,
      };
      map.set(m.contactWaId, c);
    }
    if (!c.contactName && m.contactName) c.contactName = m.contactName;
    if (m.direction === "INBOUND") {
      if (!c.lastInboundAt) c.lastInboundAt = m.timestamp.toISOString();
      if (!m.readAt) c.unread++;
    }
  }

  return NextResponse.json({ conversations: [...map.values()] });
}

// POST { accountId, contact } -> mark that conversation's incoming messages as read
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const r = await resolveAccount(String(body.accountId ?? ""));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const contact = String(body.contact ?? "");
  if (!contact) return NextResponse.json({ error: "contact is required" }, { status: 400 });
  const result = await prisma.whatsAppMessage.updateMany({
    where: { socialAccountId: r.accountId, contactWaId: contact, direction: "INBOUND", readAt: null },
    data: { readAt: new Date() },
  });
  return NextResponse.json({ ok: true, marked: result.count });
}
