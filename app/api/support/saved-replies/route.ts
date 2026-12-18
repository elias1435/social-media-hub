import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const replies = await prisma.savedReply.findMany({ where: { organizationId: access.organizationId }, orderBy: { title: "asc" }, select: { id: true, title: true, body: true, shortcut: true } });
  return NextResponse.json({ replies });
}

export async function POST(req: NextRequest) {
  const access = await getSupportAccess();
  if (!access?.canReply) return forbidden();
  const body = await req.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 80) : "";
  const text = typeof body?.body === "string" ? body.body.trim().slice(0, 4000) : "";
  const shortcut = typeof body?.shortcut === "string" ? body.shortcut.trim().replace(/[^\w-]/g, "").slice(0, 30) || null : null;
  if (!title || !text) return fail("Title and text are required");
  const reply = await prisma.savedReply.create({
    data: { organizationId: access.organizationId, title, body: text, shortcut, createdById: access.userId },
    select: { id: true, title: true, body: true, shortcut: true },
  });
  return NextResponse.json({ reply });
}

export async function DELETE(req: NextRequest) {
  const access = await getSupportAccess();
  if (!access?.canReply) return forbidden();
  const id = req.nextUrl.searchParams.get("id") || "";
  await prisma.savedReply.deleteMany({ where: { id, organizationId: access.organizationId } });
  return NextResponse.json({ ok: true });
}
