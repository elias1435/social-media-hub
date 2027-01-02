import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { parseCommentRule, serializeCommentRule } from "@/lib/support/comment-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "marketing");
  if (!access) return forbidden();
  const [rules, log] = await Promise.all([
    prisma.commentRule.findMany({ where: { organizationId: access.organizationId }, orderBy: { createdAt: "asc" } }),
    prisma.commentReplyLog.groupBy({ by: ["ruleId", "outcome"], where: { organizationId: access.organizationId }, _count: { _all: true } }),
  ]);
  return NextResponse.json({
    rules: rules.map((r) => ({ ...serializeCommentRule(r), stats: Object.fromEntries(log.filter((l) => l.ruleId === r.id).map((l) => [l.outcome, l._count._all])) })),
  });
}

export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "marketing");
  if (!access) return forbidden();
  const parsed = await parseCommentRule(await req.json().catch(() => null), access.organizationId);
  if ("error" in parsed) return fail(parsed.error);
  if ((await prisma.commentRule.count({ where: { organizationId: access.organizationId } })) >= 30) return fail("At most 30 comment rules");
  const rule = await prisma.commentRule.create({ data: { ...parsed.data, organizationId: access.organizationId, enabledAt: parsed.data.enabled ? new Date() : null } });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_COMMENT_RULE_CREATED", entityType: "CommentRule", entityId: rule.id, details: { enabled: rule.enabled } } }).catch(() => null);
  return NextResponse.json({ rule: serializeCommentRule(rule) }, { status: 201 });
}
