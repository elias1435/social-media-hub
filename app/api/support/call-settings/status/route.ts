import { NextResponse } from "next/server";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { forbidden } from "@/lib/support/http";
import { callStatus } from "@/lib/support/calls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: whether calling is set up, for the inbox Call button. No secrets.
export async function GET() {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.inboxView, "calls");
  if (!access) return forbidden();
  const [status, caller] = await Promise.all([callStatus(access.organizationId), getSupportAccess(SUPPORT_PERMISSIONS.callsUse, "calls")]);
  return NextResponse.json({ ...status, canCall: Boolean(caller) });
}
