import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { ACCENTS } from "@/lib/appearance-presets";

export const runtime = "nodejs";

// System admins only: app-wide UI/UX defaults (spec D5).
export async function PATCH(req: NextRequest) {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.isSystemAdmin) return NextResponse.json({ error: "Only system administrators can change appearance." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || !(body.accent in ACCENTS) || !["expanded", "collapsed"].includes(body.sidebarDefault) || !["en", "bn"].includes(body.defaultLocale)) {
    return NextResponse.json({ error: "Invalid appearance settings" }, { status: 400 });
  }
  const value = { accent: body.accent, sidebarDefault: body.sidebarDefault, defaultLocale: body.defaultLocale };
  await prisma.appSetting.upsert({ where: { key: "appearance" }, create: { key: "appearance", value, updatedById: user.id }, update: { value, updatedById: user.id } });
  if (user.organizationId) {
    await prisma.activityLog.create({ data: { organizationId: user.organizationId, actorUserId: user.id, action: "APPEARANCE_UPDATED", entityType: "AppSetting", entityId: "appearance", details: value } }).catch(() => null);
  }
  return NextResponse.json({ ok: true, appearance: value });
}
