import "server-only";
import { prisma } from "@/lib/prisma";
import { generateWith, resolveCandidates } from "@/lib/ai/router";
import { PROFILE_TEXT_FIELDS, type ScopeRef } from "@/lib/support/knowledge";

const MAX_CONVERSATIONS = 40;
const MAX_EXCHANGES = 120;
const MAX_TRANSCRIPT_CHARS = 60_000;

type Exchange = { conversationId: string; customer: string; reply: string };

/** Customer question(s) followed by the human team's answer, from recent conversations (AI replies excluded). */
async function teamExchanges(scope: ScopeRef, days: number): Promise<Exchange[]> {
  const since = new Date(Date.now() - days * 86400_000);
  const convs = await prisma.supportConversation.findMany({
    where: {
      organizationId: scope.organizationId,
      ...(scope.socialAccountId ? { socialAccountId: scope.socialAccountId } : {}),
      lastMessageAt: { gte: since },
      messages: { some: { direction: { not: "IN" }, senderType: { in: ["STAFF", "PHONE"] }, timestamp: { gte: since } } },
    },
    orderBy: { lastMessageAt: "desc" },
    take: MAX_CONVERSATIONS,
    select: { id: true },
  });
  const out: Exchange[] = [];
  for (const c of convs) {
    const msgs = await prisma.supportMessage.findMany({ where: { conversationId: c.id, timestamp: { gte: since } }, orderBy: { timestamp: "asc" }, take: 200, select: { direction: true, senderType: true, body: true } });
    let question: string[] = [];
    let answer: string[] = [];
    const flush = () => {
      if (question.length && answer.length) out.push({ conversationId: c.id, customer: question.join("\n").slice(0, 500), reply: answer.join("\n").slice(0, 800) });
      question = [];
      answer = [];
    };
    for (const m of msgs) {
      const text = (m.body ?? "").trim();
      if (!text) continue;
      if (m.direction === "IN") {
        if (answer.length) flush();
        question.push(text);
      } else if (m.senderType === "STAFF" || m.senderType === "PHONE") {
        if (question.length) answer.push(text);
      } else if (answer.length || question.length) {
        flush(); // an AI or system message ends the exchange
      }
    }
    flush();
    if (out.length >= MAX_EXCHANGES) break;
  }
  return out.slice(0, MAX_EXCHANGES);
}

const SYSTEM = `You study real chats between a shop's team and its customers, to teach the shop's customer-support AI.
Return JSON only, with this shape:
{"faq":[{"question":"...","answer":"...","ref":<exchange number>}],
 "profile":[{"field":"<one of: ${Object.keys(PROFILE_TEXT_FIELDS).join(", ")}>","value":"...","ref":<exchange number>}],
 "style":[{"customer":"...","reply":"...","ref":<exchange number>}],
 "tone":"<one short sentence describing how the team writes>"}
Rules:
- faq/profile: only facts the TEAM stated clearly and that hold for every customer (delivery areas and times, payment methods, opening hours, return policy, how to order). Never facts about one customer's order. Never prices of single products (those belong in the catalog). Write answers in the language the team used.
- style: 3 to 6 typical team replies that show how the team greets, addresses and answers customers. Replace customer names with "[name]", phone numbers with "[phone]", order numbers with "[order]" and amounts of money with "[price]".
- Leave a list empty when nothing fits. Do not invent anything that is not in the chats.`;

function transcript(exchanges: Exchange[]) {
  let text = "";
  exchanges.forEach((e, i) => {
    const block = `#${i + 1}\nCustomer: ${e.customer}\nTeam: ${e.reply}\n\n`;
    if (text.length + block.length <= MAX_TRANSCRIPT_CHARS) text += block;
  });
  return text;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Reads recent team replies and stores knowledge suggestions for the owner to approve. Returns how many were added. */
export async function scanPastChats(scope: ScopeRef, days: number): Promise<{ exchanges: number; added: number }> {
  const exchanges = await teamExchanges(scope, days);
  if (!exchanges.length) return { exchanges: 0, added: 0 };
  let chain = await resolveCandidates("cheap_tasks", scope.organizationId, scope.socialAccountId);
  if (!chain.length) chain = await resolveCandidates("chat_reply", scope.organizationId, scope.socialAccountId);
  if (!chain.length) throw new Error("No AI provider is ready. A system administrator must add one in Settings → AI providers.");
  const { response } = await generateWith(chain, { organizationId: scope.organizationId, task: "cheap_tasks", sandbox: true }, { system: SYSTEM, messages: [{ role: "user", content: transcript(exchanges) }], maxTokens: 4096 });
  let parsed: { faq?: unknown[]; profile?: unknown[]; style?: unknown[]; tone?: unknown } = {};
  try {
    parsed = JSON.parse((/\{[\s\S]*\}/.exec(response.text) ?? ["{}"])[0]);
  } catch {
    throw new Error("The AI answer could not be read. Please try again.");
  }
  const refConv = (ref: unknown) => (Number.isInteger(ref) && (ref as number) >= 1 && (ref as number) <= exchanges.length ? exchanges[(ref as number) - 1].conversationId : null);
  const rows: { kind: string; field: string | null; question: string | null; value: string; sourceConversationId: string | null }[] = [];
  for (const f of (parsed.faq ?? []).slice(0, 20) as Record<string, unknown>[]) {
    const q = str(f?.question, 300);
    const a = str(f?.answer, 1000);
    if (q && a) rows.push({ kind: "FAQ", field: null, question: q, value: a, sourceConversationId: refConv(f.ref) });
  }
  for (const p of (parsed.profile ?? []).slice(0, 12) as Record<string, unknown>[]) {
    const field = str(p?.field, 40);
    const value = str(p?.value, PROFILE_TEXT_FIELDS[field] ?? 0);
    if (field in PROFILE_TEXT_FIELDS && value) rows.push({ kind: "PROFILE", field, question: null, value, sourceConversationId: refConv(p.ref) });
  }
  for (const s of (parsed.style ?? []).slice(0, 6) as Record<string, unknown>[]) {
    const customer = str(s?.customer, 300);
    const reply = str(s?.reply, 600);
    if (customer && reply) rows.push({ kind: "STYLE", field: null, question: customer, value: reply, sourceConversationId: refConv(s.ref) });
  }
  const tone = str(parsed.tone, 190);
  if (tone) rows.push({ kind: "PROFILE", field: "tone", question: null, value: tone, sourceConversationId: null });

  const existing = await prisma.knowledgeSuggestion.findMany({ where: { organizationId: scope.organizationId, socialAccountId: scope.socialAccountId, status: { in: ["PENDING", "APPROVED"] } }, select: { kind: true, field: true, question: true, value: true } });
  const key = (r: { kind: string; field: string | null; question: string | null; value: string }) => [r.kind, r.field, r.question, r.value].join("\u0000");
  const seen = new Set(existing.map(key));
  const fresh = rows.filter((r) => !seen.has(key(r)) && (seen.add(key(r)), true));
  if (fresh.length) await prisma.knowledgeSuggestion.createMany({ data: fresh.map((r) => ({ ...r, organizationId: scope.organizationId, socialAccountId: scope.socialAccountId, source: "PAST_CHATS" })) });
  return { exchanges: exchanges.length, added: fresh.length };
}
