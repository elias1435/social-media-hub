import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findVisibleConversation, getSupportAccess } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { summarizeConversation } from "@/lib/support/summary";
import { summaryWhere } from "@/lib/support/summary-query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";


// GET ?conversationId=… (latest summary of one chat) or the list: ?range&from&to&q&page (latest summary per chat)
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(undefined, "ai_care");
  if (!access) return forbidden();
  const p = req.nextUrl.searchParams;
  const conversationId = p.get("conversationId");
  if (conversationId) {
    const conv = await findVisibleConversation(access, conversationId);
    if (!conv) return fail("Conversation not found", 404);
    const s = await prisma.chatSummary.findFirst({ where: { conversationId }, orderBy: { createdAt: "desc" } });
    return NextResponse.json({ summary: s ? { body: s.body, createdAt: s.createdAt.toISOString(), coversUntil: s.coversUntil.toISOString() } : null });
  }
  const timezone = (await prisma.organizationSetting.findUnique({ where: { organizationId: access.organizationId }, select: { timezone: true } }))?.timezone || "Asia/Dhaka";
  const page = Math.max(1, Math.min(200, Number(p.get("page")) || 1));
  const rows = await prisma.chatSummary.findMany({
    where: summaryWhere(access, p, timezone),
    include: { conversation: { select: { id: true, contactName: true, contactPhone: true, externalThreadId: true, channel: true } } },
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * 50,
    take: 50,
  });
  return NextResponse.json({
    page,
    summaries: rows.map((s) => ({ id: s.id, conversationId: s.conversationId, customer: s.conversation.contactName || s.conversation.contactPhone || (s.conversation.channel === "WHATSAPP" ? "+" + s.conversation.externalThreadId : "Customer"), channel: s.conversation.channel, body: s.body, createdAt: s.createdAt.toISOString() })),
  });
}

// POST { conversationId }: write a fresh summary now.
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(undefined, "ai_care");
  if (!access?.canReply) return forbidden();
  const body = await req.json().catch(() => null);
  const conv = typeof body?.conversationId === "string" ? await findVisibleConversation(access, body.conversationId) : null;
  if (!conv) return fail("Conversation not found", 404);
  try {
    const r = await summarizeConversation(conv.id);
    if (r === "no_provider") return fail("No AI provider is set up yet", 409);
    if (r === "disabled") return fail("Chat summaries are turned off in Support settings", 409);
    const s = await prisma.chatSummary.findFirst({ where: { conversationId: conv.id }, orderBy: { createdAt: "desc" } });
    return NextResponse.json({ result: r, summary: s ? { body: s.body, createdAt: s.createdAt.toISOString(), coversUntil: s.coversUntil.toISOString() } : null });
  } catch (e) {
    return fail(e instanceof Error ? e.message.slice(0, 200) : "Summary failed", 502);
  }
}
