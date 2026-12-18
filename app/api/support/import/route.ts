import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { backfillWhatsApp, importMetaConversations } from "@/lib/support/import";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST { accountId, channel: "WHATSAPP" | "FACEBOOK" | "INSTAGRAM" } — idempotent; imported history never triggers AI.
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return forbidden();
  const body = await req.json().catch(() => null);
  const accountId = typeof body?.accountId === "string" ? body.accountId : "";
  const channel = body?.channel;
  if (!accountId || !["WHATSAPP", "FACEBOOK", "INSTAGRAM"].includes(channel)) return fail("Choose a page or number");
  const account = await prisma.socialAccount.findFirst({ where: { id: accountId, organizationId: access.organizationId }, select: { id: true, platform: true } });
  if (!account) return fail("Account not found", 404);
  try {
    if (channel === "WHATSAPP") {
      if (account.platform !== "WHATSAPP") return fail("Not a WhatsApp number");
      return NextResponse.json({ ok: true, result: await backfillWhatsApp(access.organizationId, account.id) });
    }
    if (account.platform !== "FACEBOOK") return fail("Not a Facebook Page");
    return NextResponse.json({ ok: true, result: await importMetaConversations(access.organizationId, account.id, channel, access.userId) });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Import failed", 502);
  }
}
