import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { forbidden } from "@/lib/support/http";
import { monthStart } from "@/lib/ai/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// This month's AI usage of the organization, per provider/model (no billing, estimates only).
export async function GET() {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const rows = await prisma.aiUsage.groupBy({
    by: ["providerLabel", "model", "task"],
    where: { organizationId: access.organizationId, createdAt: { gte: monthStart() } },
    _sum: { inputTokens: true, outputTokens: true, estimatedCostUsd: true },
    _count: { _all: true },
  });
  const failed = await prisma.aiUsage.count({ where: { organizationId: access.organizationId, createdAt: { gte: monthStart() }, ok: false } });
  const replies = await prisma.supportMessage.count({ where: { organizationId: access.organizationId, senderType: "AI", timestamp: { gte: monthStart() } } });
  return NextResponse.json({
    since: monthStart().toISOString(),
    replies,
    failedCalls: failed,
    totalUsd: rows.reduce((s, r) => s + Number(r._sum.estimatedCostUsd ?? 0), 0),
    rows: rows.map((r) => ({ provider: r.providerLabel, model: r.model, task: r.task, calls: r._count._all, inputTokens: r._sum.inputTokens ?? 0, outputTokens: r._sum.outputTokens ?? 0, usd: Number(r._sum.estimatedCostUsd ?? 0) })),
  });
}
