import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export function estimateCostUsd(inputTokens: number, outputTokens: number, inPer1M: number | null, outPer1M: number | null) {
  return (inputTokens * (inPer1M ?? 0) + outputTokens * (outPer1M ?? 0)) / 1_000_000;
}

export async function logAiUsage(row: {
  organizationId: string;
  conversationId?: string | null;
  task: string;
  providerId?: string | null;
  providerLabel?: string | null;
  model?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  latencyMs?: number;
  ok: boolean;
  fallbackUsed?: boolean;
  error?: string | null;
  sandbox?: boolean;
}) {
  await prisma.aiUsage
    .create({
      data: {
        ...row,
        inputTokens: row.inputTokens ?? 0,
        outputTokens: row.outputTokens ?? 0,
        estimatedCostUsd: new Prisma.Decimal((row.estimatedCostUsd ?? 0).toFixed(6)),
        latencyMs: row.latencyMs ?? 0,
        error: row.error?.slice(0, 2000) ?? null,
      },
    })
    .catch((e) => console.error("[ai] usage log failed", e instanceof Error ? e.message : e));
}

export function monthStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Estimated spend of an organization in the current (UTC) month, sandbox included. */
export async function monthlySpendUsd(organizationId: string): Promise<number> {
  const agg = await prisma.aiUsage.aggregate({ where: { organizationId, createdAt: { gte: monthStart() } }, _sum: { estimatedCostUsd: true } });
  return Number(agg._sum.estimatedCostUsd ?? 0);
}
