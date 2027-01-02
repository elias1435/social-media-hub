import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { resolveScope } from "@/lib/support/ai-scope";
import { scanPastChats } from "@/lib/support/learn";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST { scope, days } → reads recent human team replies and adds suggestions for review
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  const s = await resolveScope(access.organizationId, b?.scope);
  if (!s) return fail("Unknown page or number", 404);
  const days = [7, 30, 90].includes(Number(b?.days)) ? Number(b.days) : 30;
  try {
    const result = await scanPastChats({ organizationId: access.organizationId, socialAccountId: s.socialAccountId }, days);
    await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_KNOWLEDGE_SCANNED", entityType: "KnowledgeSuggestion", entityId: s.socialAccountId ?? access.organizationId, details: { days, ...result } } }).catch(() => null);
    return NextResponse.json(result);
  } catch (e) {
    return fail((e instanceof Error ? e.message : "Scan failed").slice(0, 300), 502);
  }
}
