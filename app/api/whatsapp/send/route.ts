import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import { decryptToken } from "@/lib/meta-connection";
import { sendText } from "@/lib/whatsapp";
import { ingestMessage } from "@/lib/support/ingest";

export const runtime = "nodejs";

// Free-form replies are only allowed within 24h of the customer's last message.
const WINDOW_MS = 24 * 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await hasOrgPermission(userId, organizationId, "whatsapp.messages.reply"))) {
    return NextResponse.json({ error: "Your role cannot reply to WhatsApp messages." }, { status: 403 });
  }

  const { accountId, to, text } = await req.json();
  const body = String(text ?? "").trim();
  if (!accountId || !to || !body) {
    return NextResponse.json({ error: "accountId, to and text are required" }, { status: 400 });
  }
  if (body.length > 4096) return NextResponse.json({ error: "Message is too long" }, { status: 400 });

  const account = await prisma.socialAccount.findFirst({
    where: { id: String(accountId), organizationId, platform: "WHATSAPP", status: "CONNECTED" },
  });
  if (!account?.accessTokenCiphertext) return NextResponse.json({ error: "Number not connected" }, { status: 404 });

  const lastInbound = await prisma.whatsAppMessage.findFirst({
    where: { socialAccountId: account.id, contactWaId: String(to), direction: "INBOUND" },
    orderBy: { timestamp: "desc" },
  });
  if (!lastInbound || Date.now() - lastInbound.timestamp.getTime() > WINDOW_MS) {
    return NextResponse.json(
      { error: "Outside the 24-hour customer service window. Send an approved template instead." },
      { status: 409 },
    );
  }

  try {
    const res = await sendText(account.externalAccountId, decryptToken(account.accessTokenCiphertext), String(to), body);
    const waMessageId = res.messages?.[0]?.id;
    if (waMessageId) {
      await prisma.whatsAppMessage.create({
        data: {
          organizationId,
          socialAccountId: account.id,
          waMessageId,
          contactWaId: String(to),
          contactName: lastInbound.contactName,
          direction: "OUTBOUND",
          type: "text",
          body,
          status: "sent",
          sentByUserId: userId,
          timestamp: new Date(),
        },
      });
      // Support Suite dual-write (spec D1).
      await ingestMessage({
        organizationId,
        socialAccountId: account.id,
        channel: "WHATSAPP",
        externalThreadId: String(to),
        message: { externalId: waMessageId, direction: "OUT", senderType: "STAFF", senderUserId: userId, type: "text", body, status: "sent", timestamp: new Date() },
      }).catch(() => null);
    }
    return NextResponse.json({ ok: true, id: waMessageId ?? null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Send failed" }, { status: 502 });
  }
}
