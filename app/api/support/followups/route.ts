import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const view = (r: { enabled: boolean; delayMinutes: number; maxAttempts: number; message: string } | null) =>
  r ? { enabled: r.enabled, delayMinutes: r.delayMinutes, maxAttempts: r.maxAttempts, message: r.message } : { enabled: false, delayMinutes: 120, maxAttempts: 1, message: "" };

// GET ?scope=org|<socialAccountId>
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "marketing");
  if (!access) return forbidden();
  const scope = req.nextUrl.searchParams.get("scope");
  const socialAccountId = scope && scope !== "org" ? scope : null;
  const [own, org] = await Promise.all([
    socialAccountId ? prisma.followUpRule.findFirst({ where: { organizationId: access.organizationId, socialAccountId } }) : null,
    prisma.followUpRule.findFirst({ where: { organizationId: access.organizationId, socialAccountId: null } }),
  ]);
  return NextResponse.json({ rule: view(socialAccountId ? own ?? org : org), own: socialAccountId ? Boolean(own) : true });
}

// PUT { scope, enabled, delayMinutes (30–1380), maxAttempts (1–3), message }
export async function PUT(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "marketing");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Invalid request");
  const socialAccountId = typeof b.scope === "string" && b.scope !== "org" ? b.scope : null;
  if (socialAccountId && !(await prisma.socialAccount.count({ where: { id: socialAccountId, organizationId: access.organizationId } }))) return fail("Page or number not found", 404);
  const delayMinutes = Math.floor(Number(b.delayMinutes));
  const maxAttempts = Math.floor(Number(b.maxAttempts));
  const message = typeof b.message === "string" ? b.message.trim() : "";
  const enabled = Boolean(b.enabled);
  if (!Number.isFinite(delayMinutes) || delayMinutes < 30 || delayMinutes > 1380) return fail("Wait between 30 minutes and 23 hours");
  if (!Number.isFinite(maxAttempts) || maxAttempts < 1 || maxAttempts > 3) return fail("Follow-ups per customer: 1 to 3");
  if (enabled && !message) return fail("Write the follow-up message first");
  if (message.length > 1000) return fail("The message is too long (1000 characters max)");
  const data = { enabled, delayMinutes, maxAttempts, message };
  const existing = await prisma.followUpRule.findFirst({ where: { organizationId: access.organizationId, socialAccountId } });
  const saved = existing ? await prisma.followUpRule.update({ where: { id: existing.id }, data }) : await prisma.followUpRule.create({ data: { ...data, organizationId: access.organizationId, socialAccountId } });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_FOLLOWUPS_UPDATED", entityType: "FollowUpRule", entityId: saved.id, details: { enabled, delayMinutes, maxAttempts, scope: socialAccountId ?? "org" } } }).catch(() => null);
  return NextResponse.json({ rule: view(saved), own: true });
}
