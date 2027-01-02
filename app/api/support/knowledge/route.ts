import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { resolveScope } from "@/lib/support/ai-scope";
import { removeStyleExample, scopedProfile } from "@/lib/support/knowledge";
import { parseStyleExamples } from "@/lib/support/ai-prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?scope=&status=PENDING|APPROVED|REJECTED → suggestions + the approved reply-style examples in use
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const s = await resolveScope(access.organizationId, req.nextUrl.searchParams.get("scope"));
  if (!s) return fail("Unknown page or number", 404);
  const status = req.nextUrl.searchParams.get("status") ?? "PENDING";
  if (!["PENDING", "APPROVED", "REJECTED"].includes(status)) return fail("Invalid status");
  const scope = { organizationId: access.organizationId, socialAccountId: s.socialAccountId };
  const [suggestions, profile] = await Promise.all([
    prisma.knowledgeSuggestion.findMany({ where: { ...scope, status }, orderBy: { createdAt: "desc" }, take: 200 }),
    scopedProfile(scope),
  ]);
  return NextResponse.json({
    suggestions: suggestions.map((x) => ({ id: x.id, kind: x.kind, field: x.field, question: x.question, value: x.value, source: x.source, conversationId: x.sourceConversationId, status: x.status, createdAt: x.createdAt })),
    styleExamples: parseStyleExamples(profile?.styleExamples),
  });
}

// DELETE ?scope=&styleIndex=N → stop using one reply-style example
export async function DELETE(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const s = await resolveScope(access.organizationId, req.nextUrl.searchParams.get("scope"));
  const index = Number(req.nextUrl.searchParams.get("styleIndex"));
  if (!s || !Number.isInteger(index) || index < 0) return fail("Invalid request");
  await removeStyleExample({ organizationId: access.organizationId, socialAccountId: s.socialAccountId }, index);
  return NextResponse.json({ ok: true });
}
