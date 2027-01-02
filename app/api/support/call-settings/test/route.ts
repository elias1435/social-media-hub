import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { serializeCallSettings, testSipServer, validWssUrl } from "@/lib/support/calls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST: checks the saved server answers over wss. Does not register or call.
export async function POST() {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "calls");
  if (!access) return forbidden();
  const row = await prisma.callSettings.findUnique({ where: { organizationId: access.organizationId } });
  if (!row?.sipWssUrl || !validWssUrl(row.sipWssUrl)) return fail("Save a wss:// server address first");
  const result = await testSipServer(row.sipWssUrl);
  const saved = await prisma.callSettings.update({
    where: { organizationId: access.organizationId },
    data: { lastTestOk: result.ok, lastTestAt: new Date(), lastTestError: result.ok ? null : result.error ?? "Failed" },
  });
  return NextResponse.json({ ok: result.ok, error: result.error ?? null, latencyMs: result.latencyMs, settings: serializeCallSettings(saved) });
}
