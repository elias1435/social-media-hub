import { NextRequest, NextResponse } from "next/server";
import type { Prisma, SupportChannel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, visibleConversationWhere } from "@/lib/support/permissions";
import { conversationListInclude, serializeConversation } from "@/lib/support/serialize";
import { forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHANNELS: SupportChannel[] = ["FACEBOOK", "INSTAGRAM", "WHATSAPP", "WEBSITE", "CALL"];

// GET ?tab=messages|unreplied&channel=WHATSAPP&account=<socialAccountId>&q=<search>&before=<iso>
export async function GET(req: NextRequest) {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const p = req.nextUrl.searchParams;
  const tab = p.get("tab") || "messages";
  const channel = p.get("channel") as SupportChannel | null;
  const account = p.get("account");
  const q = (p.get("q") || "").trim().slice(0, 80);
  const before = p.get("before");

  const and: Prisma.SupportConversationWhereInput[] = [visibleConversationWhere(access)];
  if (channel && CHANNELS.includes(channel)) and.push({ channel });
  if (account) and.push({ socialAccountId: account });
  if (tab === "unreplied") and.push({ status: "OPEN", lastMessageDirection: "IN" });
  if (q) {
    const digits = q.replace(/\D/g, "");
    and.push({
      OR: [
        { contactName: { contains: q } },
        { lastMessagePreview: { contains: q } },
        ...(digits.length >= 3 ? [{ contactPhone: { contains: digits } }, { externalThreadId: { contains: digits } }] : []),
      ],
    });
  }
  if (before && !Number.isNaN(Date.parse(before))) and.push({ lastMessageAt: { lt: new Date(before) } });

  const rows = await prisma.supportConversation.findMany({
    where: { AND: and },
    include: conversationListInclude,
    orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
    take: 60,
  });
  const counts = await prisma.supportConversation.count({ where: { AND: [visibleConversationWhere(access), { status: "OPEN", lastMessageDirection: "IN" }] } });
  return NextResponse.json({ conversations: rows.map(serializeConversation), unrepliedCount: counts, serverTime: new Date().toISOString() });
}
