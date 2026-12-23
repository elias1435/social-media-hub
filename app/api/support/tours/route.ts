import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALL = "__all__";
const validKey = (k: unknown): k is string => typeof k === "string" && /^[a-z0-9-]{1,40}$/.test(k);

// GET → finished tours of the signed-in user and whether all guides are off
export async function GET() {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const rows = await prisma.userTourState.findMany({ where: { userId: access.userId }, select: { tourKey: true, completedAt: true, dismissedAll: true } });
  return NextResponse.json({ done: rows.filter((r) => r.completedAt && r.tourKey !== ALL).map((r) => r.tourKey), dismissedAll: rows.some((r) => r.tourKey === ALL && r.dismissedAll) });
}

// POST { tourKey, action: "done" | "dismissAll" | "reset" }
export async function POST(req: NextRequest) {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  const userId = access.userId;
  if (b?.action === "reset") {
    await prisma.userTourState.deleteMany({ where: { userId } });
    return NextResponse.json({ ok: true });
  }
  if (b?.action === "dismissAll") {
    await prisma.userTourState.upsert({ where: { userId_tourKey: { userId, tourKey: ALL } }, create: { userId, tourKey: ALL, dismissedAll: true }, update: { dismissedAll: true } });
    return NextResponse.json({ ok: true });
  }
  if (b?.action !== "done" || !validKey(b.tourKey)) return fail("Invalid request");
  await prisma.userTourState.upsert({ where: { userId_tourKey: { userId, tourKey: b.tourKey } }, create: { userId, tourKey: b.tourKey, completedAt: new Date() }, update: { completedAt: new Date() } });
  return NextResponse.json({ ok: true });
}
