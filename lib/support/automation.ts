import "server-only";
import { Prisma, type FollowUpRule } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { activeModules, hasModule } from "@/lib/modules/server";
import { decryptToken, graphGet } from "@/lib/meta-connection";
import { checkAiEligibility, loadAiConfig } from "@/lib/support/ai-config";
import { sendOnConversation } from "@/lib/support/send";
import { isWindowOpen } from "@/lib/support/window";

// Phase 5 automations, run by the per-minute cron. Both are OFF until the owner turns them on, and neither ever
// writes to an existing customer (Tuvia, 2026-12-23):
// - follow-ups only go to chats the AI is allowed to answer (checkAiEligibility: new customers, or chats where
//   staff switched the AI on), inside the 24h window, after the AI's own reply;
// - comment auto-replies only answer comments written after the rule was switched on, and skip anyone who
//   already had a chat with the Page before that.

const GRAPH = "https://graph.facebook.com/v26.0";
const FOLLOW_UP_MIN_DELAY = 30;
const WINDOW_MARGIN_MS = 10 * 60_000;

export const fillName = (text: string, name: string | null) => text.replace(/\{\{\s*name\s*\}\}/g, name?.trim() || "").replace(/\s+([,!?.])/g, "$1").trim();

/** The rule for a page/number: its own rule, else the organization-wide one. */
function ruleFor(rules: FollowUpRule[], socialAccountId: string) {
  return rules.find((r) => r.socialAccountId === socialAccountId) ?? rules.find((r) => !r.socialAccountId) ?? null;
}

export async function sweepFollowUps(limit = 10) {
  const rules = await prisma.followUpRule.findMany({ where: { enabled: true } });
  if (!rules.length) return { sent: 0 };
  const byOrg = new Map<string, FollowUpRule[]>();
  for (const r of rules) byOrg.set(r.organizationId, [...(byOrg.get(r.organizationId) ?? []), r]);
  let sent = 0;
  const now = Date.now();
  for (const [organizationId, orgRules] of byOrg) {
    if (!(await hasModule(organizationId, "marketing"))) continue;
    const minDelay = Math.max(FOLLOW_UP_MIN_DELAY, Math.min(...orgRules.map((r) => r.delayMinutes)));
    const candidates = await prisma.supportConversation.findMany({
      where: {
        organizationId,
        status: "OPEN",
        aiEnabled: true,
        aiPausedReason: null,
        lastMessageDirection: "OUT",
        lastOutboundAt: { lt: new Date(now - minDelay * 60_000) },
        windowExpiresAt: { gt: new Date(now + WINDOW_MARGIN_MS) },
        channel: { in: ["WHATSAPP", "FACEBOOK", "INSTAGRAM"] },
      },
      orderBy: { lastOutboundAt: "asc" },
      take: 50,
    });
    for (const conv of candidates) {
      if (sent >= limit) return { sent };
      const rule = ruleFor(orgRules, conv.socialAccountId);
      if (!rule?.enabled || !rule.message.trim()) continue;
      const delay = Math.max(FOLLOW_UP_MIN_DELAY, rule.delayMinutes);
      if (!conv.lastOutboundAt || conv.lastOutboundAt.getTime() > now - delay * 60_000) continue;
      // Count only follow-ups sent since the customer last wrote.
      const used = conv.followUpLastAt && conv.lastInboundAt && conv.followUpLastAt > conv.lastInboundAt ? conv.followUpCount : 0;
      if (used >= Math.max(1, Math.min(3, rule.maxAttempts))) continue;
      // Only after the AI's own reply (never after staff), and not once an order was placed in this chat.
      const last = await prisma.supportMessage.findFirst({ where: { conversationId: conv.id }, orderBy: { timestamp: "desc" }, select: { senderType: true } });
      if (last?.senderType !== "AI") continue;
      if (conv.lastInboundAt && (await prisma.supportOrder.count({ where: { conversationId: conv.id, status: { not: "LEAD" }, createdAt: { gte: new Date(conv.lastInboundAt.getTime() - 24 * 3_600_000) } } }))) continue;
      const cfg = await loadAiConfig(conv.organizationId, conv.socialAccountId);
      const ok = await checkAiEligibility(conv, cfg);
      if (!ok.ok || !isWindowOpen(conv.lastInboundAt)) continue;
      // Claim it, so two cron runs never send the same follow-up.
      const claimed = await prisma.supportConversation.updateMany({
        where: { id: conv.id, lastOutboundAt: conv.lastOutboundAt, followUpLastAt: conv.followUpLastAt },
        data: { followUpCount: used + 1, followUpLastAt: new Date() },
      });
      if (!claimed.count) continue;
      try {
        await sendOnConversation(conv, { kind: "text", text: fillName(rule.message, conv.contactName).slice(0, 1000) }, { type: "AI", ai: { provider: "follow-up", model: "rule" } });
        sent++;
      } catch (e) {
        console.warn("[support] follow-up not sent", e instanceof Error ? e.message : e);
      }
    }
  }
  return { sent };
}

type GraphComment = { id: string; message?: string; created_time?: string; from?: { id?: string; name?: string }; comments?: { data?: Array<{ from?: { id?: string } }> } };
type GraphPost = { id: string; comments?: { data?: GraphComment[] } };

export function keywordsOf(raw: Prisma.JsonValue | null | undefined): string[] {
  return (Array.isArray(raw) ? raw : []).filter((k): k is string => typeof k === "string" && k.trim().length > 0).map((k) => k.trim().toLowerCase());
}

export function matchesRule(rule: { postId: string | null; keywords: Prisma.JsonValue | null }, postId: string, message: string) {
  if (rule.postId && rule.postId !== postId) return false;
  const words = keywordsOf(rule.keywords);
  if (!words.length) return true;
  const text = message.toLowerCase();
  return words.some((w) => text.includes(w));
}

async function graphPost(path: string, token: string, body: Record<string, unknown>) {
  const res = await fetch(GRAPH + path, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || "Meta refused the request");
  return data as { id?: string; message_id?: string };
}

/** Comment auto-replies for Pages with an enabled rule (at most `limit` replies per run). */
export async function sweepCommentRules(limit = 10) {
  const rules = await prisma.commentRule.findMany({ where: { enabled: true, enabledAt: { not: null } }, orderBy: { createdAt: "asc" } });
  if (!rules.length) return { replied: 0, skipped: 0 };
  const pages = await prisma.socialAccount.findMany({ where: { id: { in: [...new Set(rules.map((r) => r.socialAccountId))] }, platform: "FACEBOOK", status: "CONNECTED" } });
  let replied = 0;
  let skipped = 0;
  for (const page of pages) {
    if (!page.accessTokenCiphertext) continue;
    const active = await activeModules(page.organizationId);
    if (!active.includes("marketing") || !active.includes("facebook")) continue;
    const pageRules = rules.filter((r) => r.socialAccountId === page.id);
    const oldest = Math.min(...pageRules.map((r) => r.enabledAt!.getTime()));
    let posts: GraphPost[] = [];
    let token: string;
    try {
      token = decryptToken(page.accessTokenCiphertext);
      const feed = await graphGet<{ data?: GraphPost[] }>("/" + page.externalAccountId + "/posts", token, {
        fields: "id,comments.limit(25).order(reverse_chronological){id,message,created_time,from,comments.limit(10){from}}",
        limit: "10",
      });
      posts = feed.data ?? [];
    } catch (e) {
      console.warn("[support] comment rules: could not read", page.name, e instanceof Error ? e.message : e);
      continue;
    }
    for (const post of posts) {
      for (const c of post.comments?.data ?? []) {
        if (replied >= limit) return { replied, skipped };
        const created = c.created_time ? new Date(c.created_time).getTime() : 0;
        if (!created || created < oldest) continue; // never touch comments from before the automation was on
        if (!c.from?.id || c.from.id === page.externalAccountId) continue;
        if ((c.comments?.data ?? []).some((r) => r.from?.id === page.externalAccountId)) continue; // the Page already answered
        const rule = pageRules.find((r) => created >= r.enabledAt!.getTime() && matchesRule(r, post.id, c.message ?? ""));
        if (!rule) continue;
        if (await prisma.commentReplyLog.findUnique({ where: { commentId: c.id }, select: { id: true } })) continue;
        // Someone who already chatted with the Page before the rule was on is an existing customer: the team answers.
        const known = await prisma.supportConversation.findFirst({ where: { socialAccountId: page.id, externalThreadId: c.from.id, createdAt: { lt: rule.enabledAt! } }, select: { id: true } });
        try {
          await prisma.commentReplyLog.create({ data: { organizationId: page.organizationId, commentId: c.id, ruleId: rule.id, outcome: known ? "SKIPPED_EXISTING" : "PENDING" } });
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // another run took it
          throw e;
        }
        if (known) {
          skipped++;
          continue;
        }
        const name = c.from.name?.split(" ")[0] ?? null;
        let publicReplyId: string | null = null;
        let privateReplyId: string | null = null;
        const errors: string[] = [];
        if (rule.publicReply?.trim()) {
          try {
            publicReplyId = (await graphPost("/" + encodeURIComponent(c.id) + "/comments", token, { message: fillName(rule.publicReply, name).slice(0, 2000) })).id ?? null;
          } catch (e) {
            errors.push("public: " + (e instanceof Error ? e.message : "failed"));
          }
        }
        if (rule.privateReply?.trim()) {
          try {
            const r = await graphPost("/" + encodeURIComponent(page.externalAccountId) + "/messages", token, { recipient: { comment_id: c.id }, message: { text: fillName(rule.privateReply, name).slice(0, 2000) } });
            privateReplyId = r.message_id ?? null;
          } catch (e) {
            errors.push("private: " + (e instanceof Error ? e.message : "failed"));
          }
        }
        await prisma.commentReplyLog.update({ where: { commentId: c.id }, data: { outcome: publicReplyId || privateReplyId ? "REPLIED" : "FAILED", publicReplyId, privateReplyId, error: errors.join("; ").slice(0, 1000) || null } });
        if (publicReplyId || privateReplyId) replied++;
      }
    }
  }
  return { replied, skipped };
}
