import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TAG_COLORS = ["slate", "blue", "green", "amber", "red", "purple", "pink"];

export async function GET() {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const tags = await prisma.supportTag.findMany({ where: { organizationId: access.organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true, color: true } });
  return NextResponse.json({ tags });
}

export async function POST(req: NextRequest) {
  const access = await getSupportAccess();
  if (!access?.canReply) return forbidden();
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 40) : "";
  const color = TAG_COLORS.includes(body?.color) ? body.color : "slate";
  if (!name) return fail("Tag name is required");
  const tag = await prisma.supportTag.upsert({
    where: { organizationId_name: { organizationId: access.organizationId, name } },
    create: { organizationId: access.organizationId, name, color },
    update: {},
    select: { id: true, name: true, color: true },
  });
  return NextResponse.json({ tag });
}

export async function DELETE(req: NextRequest) {
  const access = await getSupportAccess();
  if (!access?.canConfigure) return forbidden();
  const id = req.nextUrl.searchParams.get("id") || "";
  await prisma.supportTag.deleteMany({ where: { id, organizationId: access.organizationId } });
  return NextResponse.json({ ok: true });
}
