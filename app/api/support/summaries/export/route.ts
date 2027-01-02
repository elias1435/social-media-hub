import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess } from "@/lib/support/permissions";
import { forbidden } from "@/lib/support/http";
import { csvCell } from "@/lib/support/orders";
import { summaryWhere } from "@/lib/support/summary-query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: CSV of chat summaries (same filters as the list, max 5000 rows).
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(undefined, "ai_care");
  if (!access) return forbidden();
  const timezone = (await prisma.organizationSetting.findUnique({ where: { organizationId: access.organizationId }, select: { timezone: true } }))?.timezone || "Asia/Dhaka";
  const rows = await prisma.chatSummary.findMany({
    where: summaryWhere(access, req.nextUrl.searchParams, timezone),
    include: { conversation: { select: { contactName: true, contactPhone: true, externalThreadId: true, channel: true } } },
    orderBy: { createdAt: "desc" },
    take: 5000,
  });
  const when = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d).replace(",", "");
  const lines = rows.map((s) => [when(s.createdAt), s.conversation.channel, s.conversation.contactName ?? "", s.conversation.contactPhone ?? (s.conversation.channel === "WHATSAPP" ? s.conversation.externalThreadId : ""), s.body].map(csvCell).join(","));
  return new Response("\uFEFF" + [["Written", "Channel", "Customer", "Phone", "Summary"].map(csvCell).join(","), ...lines].join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="chat-summaries-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
