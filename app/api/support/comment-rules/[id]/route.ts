import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { parseCommentRule, serializeCommentRule } from "@/lib/support/comment-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// PUT: full rule. Switching a rule on (again) sets enabledAt = now, so older comments are never answered.
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/support/comment-rules/[id]">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "marketing");
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const rule = await prisma.commentRule.findFirst({ where: { id, organizationId: access.organizationId } });
  if (!rule) return fail("Rule not found", 404);
  const parsed = await parseCommentRule(await req.json().catch(() => null), access.organizationId);
  if ("error" in parsed) return fail(parsed.error);
  const enabledAt = parsed.data.enabled ? (rule.enabled ? rule.enabledAt : new Date()) : null;
  const saved = await prisma.commentRule.update({ where: { id }, data: { ...parsed.data, enabledAt } });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_COMMENT_RULE_UPDATED", entityType: "CommentRule", entityId: id, details: { enabled: saved.enabled } } }).catch(() => null);
  return NextResponse.json({ rule: serializeCommentRule(saved) });
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/support/comment-rules/[id]">) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "marketing");
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const removed = await prisma.commentRule.deleteMany({ where: { id, organizationId: access.organizationId } });
  if (!removed.count) return fail("Rule not found", 404);
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_COMMENT_RULE_DELETED", entityType: "CommentRule", entityId: id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
