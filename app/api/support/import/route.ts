import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { backfillWhatsApp, explainImportError, importMetaConversations } from "@/lib/support/import";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST { accountId, channel: "WHATSAPP" | "FACEBOOK" | "INSTAGRAM", cursor? } — idempotent; imported history never triggers AI.
// Works in time-boxed chunks: call again with the returned cursor until it is null.
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return forbidden();
  const body = await req.json().catch(() => null);
  const accountId = typeof body?.accountId === "string" ? body.accountId : "";
  const channel = body?.channel;
  const cursor = typeof body?.cursor === "string" && body.cursor.length < 2000 ? body.cursor : null;
  if (!accountId || !["WHATSAPP", "FACEBOOK", "INSTAGRAM"].includes(channel)) return fail("Choose a page or number");
  if (access.hiddenChannels.includes(channel)) return fail("This channel is switched off for your company.", 403);
  const account = await prisma.socialAccount.findFirst({ where: { id: accountId, organizationId: access.organizationId }, select: { id: true, platform: true } });
  if (!account) return fail("Account not found", 404);
  try {
    if (channel === "WHATSAPP") {
      if (account.platform !== "WHATSAPP") return fail("Not a WhatsApp number");
      return NextResponse.json({ ok: true, ...(await backfillWhatsApp(access.organizationId, account.id, cursor)) });
    }
    if (account.platform !== "FACEBOOK") return fail("Not a Facebook Page");
    return NextResponse.json({ ok: true, ...(await importMetaConversations(access.organizationId, account.id, channel, access.userId, cursor)) });
  } catch (e) {
    console.error("[support-import] failed", channel, e instanceof Error ? e.message : e);
    return fail(explainImportError(e), 502);
  }
}
