import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";

// PATCH { inboxVisibility: "ASSIGNED" | "ALL" }
export async function PATCH(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return forbidden();
  const body = await req.json().catch(() => null);
  const inboxVisibility = body?.inboxVisibility;
  if (!["ASSIGNED", "ALL"].includes(inboxVisibility)) return fail("Invalid visibility");
  await prisma.organizationSetting.upsert({
    where: { organizationId: access.organizationId },
    create: { organizationId: access.organizationId, inboxVisibility },
    update: { inboxVisibility },
  });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_SETTINGS_UPDATED", entityType: "OrganizationSetting", entityId: access.organizationId, details: { inboxVisibility } } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
