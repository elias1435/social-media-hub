import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { enableLiveInbox } from "@/lib/support/import";
import { PAGE_SUBSCRIBED_FIELDS, pageSubscribedFields } from "@/lib/support/channels/meta";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: which messaging webhook fields this Page is subscribed to.
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/support/accounts/[id]/subscribe">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access || access.hiddenChannels.includes("FACEBOOK")) return forbidden();
  const { id } = await ctx.params;
  const account = await prisma.socialAccount.findFirst({ where: { id, organizationId: access.organizationId, platform: "FACEBOOK", status: "CONNECTED" } });
  if (!account?.accessTokenCiphertext) return fail("Facebook Page not connected", 404);
  try {
    const fields = await pageSubscribedFields(account.externalAccountId, decryptToken(account.accessTokenCiphertext));
    const meta = (account.metadata ?? {}) as { instagramId?: string | null; instagramUsername?: string | null };
    return NextResponse.json({ fields, live: PAGE_SUBSCRIBED_FIELDS.every((f) => fields.includes(f)), instagramId: meta.instagramId ?? null, instagramUsername: meta.instagramUsername ?? null });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not read subscription", 502);
  }
}

// POST: subscribe the Page to messaging webhooks (enables the live Messenger/Instagram inbox).
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/support/accounts/[id]/subscribe">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access || access.hiddenChannels.includes("FACEBOOK")) return forbidden();
  const { id } = await ctx.params;
  try {
    const result = await enableLiveInbox(access.organizationId, id);
    await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_PAGE_SUBSCRIBED", entityType: "SocialAccount", entityId: id, details: result } }).catch(() => null);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Subscription failed", 502);
  }
}
