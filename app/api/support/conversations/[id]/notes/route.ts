import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findVisibleConversation, getSupportAccess } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/support/conversations/[id]/notes">) {
  const access = await getSupportAccess();
  if (!access?.canReply) return forbidden();
  const { id } = await ctx.params;
  const conv = await findVisibleConversation(access, id);
  if (!conv) return fail("Conversation not found", 404);
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 4000) return fail("Notes must be 1–4000 characters");
  const note = await prisma.supportNote.create({ data: { organizationId: access.organizationId, conversationId: id, authorId: access.userId, text } });
  return NextResponse.json({ ok: true, id: note.id });
}
