import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { addStyleExample, appendFaq, updateProfileFields } from "@/lib/support/knowledge";

export const runtime = "nodejs";

// PATCH { action: "approve" | "reject", question?, value? } — approve applies the (optionally edited) suggestion.
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/support/knowledge/[id]">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const s = await prisma.knowledgeSuggestion.findFirst({ where: { id, organizationId: access.organizationId } });
  if (!s) return fail("Not found", 404);
  if (s.status !== "PENDING") return fail("Already reviewed", 409);
  const b = await req.json().catch(() => null);
  const action = b?.action;
  if (action !== "approve" && action !== "reject") return fail("Invalid action");
  const question = typeof b?.question === "string" && b.question.trim() ? b.question.trim().slice(0, 300) : s.question;
  const value = typeof b?.value === "string" && b.value.trim() ? b.value.trim().slice(0, 4000) : s.value;
  if (action === "approve") {
    const scope = { organizationId: s.organizationId, socialAccountId: s.socialAccountId };
    if (s.kind === "FAQ") {
      const r = await appendFaq(scope, question ?? "", value);
      if ("error" in r) return fail(r.error ?? "Could not save");
    } else if (s.kind === "PROFILE" && s.field) {
      const r = await updateProfileFields(scope, { [s.field]: value });
      if ("error" in r) return fail(r.error);
    } else if (s.kind === "STYLE") {
      await addStyleExample(scope, { customer: question ?? "", reply: value });
    } else return fail("Unknown suggestion");
  }
  await prisma.knowledgeSuggestion.update({ where: { id }, data: { status: action === "approve" ? "APPROVED" : "REJECTED", question, value, reviewedById: access.userId, reviewedAt: new Date() } });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: action === "approve" ? "SUPPORT_KNOWLEDGE_APPROVED" : "SUPPORT_KNOWLEDGE_REJECTED", entityType: "KnowledgeSuggestion", entityId: id, details: { kind: s.kind, field: s.field } } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
