import "server-only";
import { after } from "next/server";
import { Prisma, type SupportConversation } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AiProviderError } from "@/lib/ai/types";
import { checkAiEligibility, loadAiConfig, MERGE_WAIT_MAX, MERGE_WAIT_MIN } from "@/lib/support/ai-config";
import { runAiPipeline } from "@/lib/support/ai-pipeline";
import { notifySupportTeam } from "@/lib/support/notify";
import { sendOnConversation, SendError } from "@/lib/support/send";
import { createTicket, type TicketReason } from "@/lib/support/tickets";

export const AI_REPLY_KIND = "ai_reply";
const LOCK_MS = 300_000; // covers 5 tool rounds with one fallback each (20s timeout per call)
const MAX_ATTEMPTS = 3;
const keyOf = (conversationId: string) => `${AI_REPLY_KIND}:${conversationId}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clampWait = (s: number) => Math.min(MERGE_WAIT_MAX, Math.max(MERGE_WAIT_MIN, s || MERGE_WAIT_MIN));

/** Pauses the AI on one conversation and tells the team (reply limit, handoff, errors, unknown image). */
async function pauseAi(conv: SupportConversation, reason: string, title: string, description: string) {
  const changed = await prisma.supportConversation.updateMany({ where: { id: conv.id, aiPausedReason: null }, data: { aiPausedReason: reason, aiPausedAt: new Date() } });
  if (changed.count) await notifySupportTeam(conv, title, description);
}

/** Phase 4: every AI handoff also leaves a ticket for the team (the pause notice already told them). */
async function ticketFor(conv: SupportConversation, reason: TicketReason, details: string, orderId?: string | null) {
  await createTicket({ organizationId: conv.organizationId, conversationId: conv.id, orderId: orderId ?? null, reason, details, createdBy: "AI", quiet: true }).catch((e) => console.error("[ai] ticket failed", e instanceof Error ? e.message : e));
}

/**
 * Schedules (or re-schedules) the AI reply for a conversation after a customer message (spec §5.2 steps 1–2).
 * A newer message pushes the job forward, which restarts the merge wait. Must be called inside a request.
 */
export async function scheduleAiReply(conversationId: string, opts: { useAfter?: boolean } = {}) {
  const conv = await prisma.supportConversation.findUnique({ where: { id: conversationId } });
  if (!conv) return;
  const cfg = await loadAiConfig(conv.organizationId, conv.socialAccountId);
  const ok = await checkAiEligibility(conv, cfg);
  if (!ok.ok) {
    if (ok.reason === "REPLY_LIMIT" && !conv.aiPausedReason) {
      await pauseAi(conv, "REPLY_LIMIT", "AI handed a chat to the team", `The AI reached its reply limit (${cfg.settings.replyLimitPerCustomer}) for this customer.`);
      await ticketFor(conv, "HUMAN_REQUEST", `The AI reached its reply limit (${cfg.settings.replyLimitPerCustomer}).`);
    }
    return;
  }
  const wait = clampWait(cfg.settings.mergeWaitSeconds);
  const scheduledAt = new Date(Date.now() + wait * 1000);
  const dedupeKey = keyOf(conv.id);
  for (let i = 0; i < 2; i++) {
    const existing = await prisma.automationJob.findUnique({ where: { dedupeKey }, select: { id: true, status: true } });
    if (existing && (existing.status === "PENDING" || existing.status === "RUNNING")) {
      await prisma.automationJob.update({ where: { id: existing.id }, data: { scheduledAt } });
      break;
    }
    if (existing) await prisma.automationJob.update({ where: { id: existing.id }, data: { dedupeKey: null } });
    try {
      await prisma.automationJob.create({ data: { organizationId: conv.organizationId, kind: AI_REPLY_KIND, status: "PENDING", payload: { conversationId: conv.id }, scheduledAt, dedupeKey, maxAttempts: MAX_ATTEMPTS } });
      break;
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e; // raced: loop and update instead
    }
  }
  if (opts.useAfter !== false) {
    after(async () => {
      await sleep(wait * 1000 + 500);
      await runAiReplyIfDue(conv.id).catch((e) => console.error("[ai] reply run failed", e instanceof Error ? e.message : e));
    });
  }
}

type RunOutcome = "not_due" | "busy" | "skipped" | "replied" | "paused" | "retry" | "failed" | "review";

/**
 * Runs the AI reply if its job is due (spec §5.2 steps 3–5). Safe to call from several places at once:
 * the conversation lock and the job claim make sure only one caller replies.
 */
export async function runAiReplyIfDue(conversationId: string, depth = 0): Promise<RunOutcome> {
  const job = await prisma.automationJob.findUnique({ where: { dedupeKey: keyOf(conversationId) } });
  if (!job || job.status !== "PENDING") return "not_due";
  if (job.scheduledAt.getTime() > Date.now() + 250) return "not_due"; // a newer message moved it; its own timer runs it

  const now = new Date();
  const locked = await prisma.supportConversation.updateMany({
    where: { id: conversationId, OR: [{ aiLockUntil: null }, { aiLockUntil: { lt: now } }] },
    data: { aiLockUntil: new Date(now.getTime() + LOCK_MS), aiTyping: true },
  });
  if (!locked.count) return "busy";
  const claimed = await prisma.automationJob.updateMany({
    where: { id: job.id, status: "PENDING", scheduledAt: { lte: new Date(Date.now() + 250) } },
    data: { status: "RUNNING", attempts: { increment: 1 }, lockedUntil: new Date(Date.now() + LOCK_MS) },
  });
  if (!claimed.count) {
    await prisma.supportConversation.update({ where: { id: conversationId }, data: { aiLockUntil: null, aiTyping: false } });
    return "busy";
  }

  let outcome: RunOutcome = "skipped";
  let snapshot: Date | null = null;
  try {
    const r = await answer(conversationId);
    outcome = r.outcome;
    snapshot = r.snapshot;
    await prisma.automationJob.update({ where: { id: job.id }, data: { status: "COMPLETED", completedAt: new Date(), lockedUntil: null, lastError: null, dedupeKey: null } });
  } catch (e) {
    const message = e instanceof Error ? e.message : "AI reply failed";
    const conv = await prisma.supportConversation.findUnique({ where: { id: conversationId } });
    if (e instanceof AiProviderError) {
      // Nothing was sent: retry with backoff, then pause and tell the team.
      if (job.attempts + 1 < MAX_ATTEMPTS && e.retryable) {
        await prisma.automationJob.update({ where: { id: job.id }, data: { status: "PENDING", lockedUntil: null, lastError: message.slice(0, 2000), scheduledAt: new Date(Date.now() + 30_000 * (job.attempts + 1)) } });
        outcome = "retry";
      } else {
        await prisma.automationJob.update({ where: { id: job.id }, data: { status: "FAILED", lockedUntil: null, lastError: message.slice(0, 2000), dedupeKey: null } });
        if (conv) await pauseAi(conv, "ERROR", "AI could not reply", "The AI provider failed: " + message.slice(0, 200));
        outcome = "failed";
      }
    } else if (e instanceof SendError && e.code === "WINDOW_CLOSED") {
      await prisma.automationJob.update({ where: { id: job.id }, data: { status: "COMPLETED", completedAt: new Date(), lockedUntil: null, lastError: message, dedupeKey: null } });
      outcome = "skipped";
    } else {
      // A send may or may not have reached Meta: never retry automatically (no double replies).
      await prisma.automationJob.update({ where: { id: job.id }, data: { status: "NEEDS_REVIEW", lockedUntil: null, lastError: message.slice(0, 2000), dedupeKey: null } });
      if (conv) await pauseAi(conv, "ERROR", "AI reply needs a check", "Sending the AI reply failed: " + message.slice(0, 200));
      outcome = "review";
    }
  } finally {
    await prisma.supportConversation.update({ where: { id: conversationId }, data: { aiLockUntil: null, aiTyping: false } }).catch(() => null);
  }

  // A customer message that arrived while the model was thinking gets its own turn.
  if (snapshot && (outcome === "replied" || outcome === "skipped") && depth < 2) {
    const newer = await prisma.supportMessage.count({ where: { conversationId, direction: "IN", timestamp: { gt: snapshot } } });
    if (newer) {
      await scheduleAiReply(conversationId, { useAfter: false }).catch(() => null);
      const next = await prisma.automationJob.findUnique({ where: { dedupeKey: keyOf(conversationId) }, select: { scheduledAt: true } });
      if (next) {
        await sleep(Math.max(0, next.scheduledAt.getTime() - Date.now()) + 300);
        await runAiReplyIfDue(conversationId, depth + 1);
      }
    }
  }
  return outcome;
}

async function answer(conversationId: string): Promise<{ outcome: RunOutcome; snapshot: Date | null }> {
  const conv = await prisma.supportConversation.findUnique({ where: { id: conversationId } });
  if (!conv) return { outcome: "skipped", snapshot: null };
  const cfg = await loadAiConfig(conv.organizationId, conv.socialAccountId);
  const ok = await checkAiEligibility(conv, cfg);
  if (!ok.ok) {
    if (ok.reason === "REPLY_LIMIT") await pauseAi(conv, "REPLY_LIMIT", "AI handed a chat to the team", `The AI reached its reply limit (${cfg.settings.replyLimitPerCustomer}) for this customer.`);
    return { outcome: "skipped", snapshot: null };
  }

  const lastReply = await prisma.supportMessage.findFirst({ where: { conversationId, direction: { in: ["OUT", "ECHO"] } }, orderBy: { timestamp: "desc" }, select: { timestamp: true } });
  const pending = await prisma.supportMessage.findMany({
    where: { conversationId, direction: "IN", ...(lastReply ? { timestamp: { gt: lastReply.timestamp } } : {}) },
    orderBy: { timestamp: "asc" },
    take: 20,
    select: { body: true, type: true, attachments: true, timestamp: true },
  });
  if (!pending.length) return { outcome: "skipped", snapshot: null };
  const snapshot = pending[pending.length - 1].timestamp;
  const history = (
    await prisma.supportMessage.findMany({ where: { conversationId, timestamp: { lt: pending[0].timestamp } }, orderBy: { timestamp: "desc" }, take: 30, select: { direction: true, body: true, type: true } })
  ).reverse();

  const result = await runAiPipeline({
    scope: { organizationId: conv.organizationId, socialAccountId: conv.socialAccountId, conversationId: conv.id, sandbox: false },
    channel: conv.channel,
    customerName: conv.contactName,
    cfg,
    history,
    pending,
  });

  if (result.kind === "pause") {
    await pauseAi(conv, "UNKNOWN_IMAGE", "Customer sent a photo the AI does not know", "AI paused so the team can answer. " + result.note.slice(0, 150));
    await ticketFor(conv, "UNKNOWN_IMAGE", result.note.slice(0, 500));
    return { outcome: "paused", snapshot };
  }

  // Re-check right before sending: a human may have replied, or someone switched the AI off, while the model was thinking.
  const fresh = await prisma.supportConversation.findUnique({ where: { id: conversationId } });
  if (!fresh || !fresh.aiEnabled || fresh.aiPausedReason) return { outcome: "skipped", snapshot };
  const humanReplied = await prisma.supportMessage.count({ where: { conversationId, direction: { in: ["OUT", "ECHO"] }, timestamp: { gt: lastReply?.timestamp ?? new Date(0) } } });
  if (humanReplied) return { outcome: "skipped", snapshot };

  const ai = { provider: result.provider, model: result.model };
  await sendOnConversation(fresh, { kind: "text", text: result.text }, { type: "AI", ai });
  await prisma.supportConversation.update({ where: { id: conversationId }, data: { aiReplyCount: { increment: 1 } } });
  for (const url of result.images) {
    try {
      await sendOnConversation(fresh, { kind: "image_url", url }, { type: "AI", ai });
    } catch (e) {
      console.warn("[ai] product photo not sent", e instanceof Error ? e.message : e);
    }
  }
  for (const url of result.videos) {
    try {
      await sendOnConversation(fresh, { kind: "video_url", url }, { type: "AI", ai });
    } catch (e) {
      console.warn("[ai] product video not sent", e instanceof Error ? e.message : e);
    }
  }
  if (result.guardrail) {
    await prisma.activityLog
      .create({ data: { organizationId: conv.organizationId, action: "SUPPORT_AI_GUARDRAIL_BLOCKED", entityType: "SupportConversation", entityId: conv.id, details: { unverifiedAmounts: result.guardrail, provider: result.provider, model: result.model } } })
      .catch(() => null);
  }
  if (result.handoff) {
    await pauseAi(fresh, "HANDOFF", "AI handed a chat to the team", result.handoff);
    if (!result.ticketCreated) await ticketFor(fresh, result.handoffCategory ?? "HUMAN_REQUEST", result.handoff, result.orderId);
  }
  return { outcome: "replied", snapshot };
}

/**
 * Cron sweep (spec §5.2 step 6): runs due ai_reply jobs that a restart may have dropped, and frees jobs that
 * were interrupted mid-run. Runs before the generic automation loop.
 */
export async function sweepAiReplyJobs(budgetMs = 40_000) {
  const started = Date.now();
  const stale = await prisma.automationJob.findMany({ where: { kind: AI_REPLY_KIND, status: "RUNNING", lockedUntil: { lt: new Date() } }, select: { id: true, payload: true } });
  for (const s of stale) {
    // The process died mid-reply: we cannot know whether Meta got the message, so a human checks it.
    await prisma.automationJob.update({ where: { id: s.id }, data: { status: "NEEDS_REVIEW", lockedUntil: null, dedupeKey: null, lastError: "Worker interrupted during an AI reply; check the conversation." } });
    const conversationId = (s.payload as { conversationId?: string } | null)?.conversationId;
    if (conversationId) {
      const conv = await prisma.supportConversation.findUnique({ where: { id: conversationId } });
      if (conv) {
        await prisma.supportConversation.update({ where: { id: conv.id }, data: { aiLockUntil: null, aiTyping: false } });
        await pauseAi(conv, "ERROR", "AI reply needs a check", "The server restarted while the AI was replying.");
      }
    }
  }
  const due = await prisma.automationJob.findMany({ where: { kind: AI_REPLY_KIND, status: "PENDING", scheduledAt: { lte: new Date() } }, orderBy: { scheduledAt: "asc" }, take: 10, select: { payload: true } });
  const results: Record<string, number> = {};
  for (const d of due) {
    if (Date.now() - started > budgetMs) break;
    const conversationId = (d.payload as { conversationId?: string } | null)?.conversationId;
    if (!conversationId) continue;
    const r = await runAiReplyIfDue(conversationId).catch(() => "failed" as const);
    results[r] = (results[r] ?? 0) + 1;
  }
  return { interrupted: stale.length, due: due.length, results };
}
