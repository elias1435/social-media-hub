import "server-only";
import type { SupportMessage } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { detectLanguage, HANDOFF_MESSAGE, SAFE_PRICE_MESSAGE } from "@/lib/ai/language";
import { expandAllowed, unverifiedAmounts } from "@/lib/ai/guardrails";
import { generateWith, resolveCandidates, type AiCandidate } from "@/lib/ai/router";
import type { AiContentPart, AiMessage } from "@/lib/ai/types";
import type { AiConfig } from "@/lib/support/ai-config";
import { buildSystemPrompt } from "@/lib/support/ai-prompt";
import { catalogScope, newToolState, runTool, toolDefs, type ToolScope } from "@/lib/support/ai-tools";
import { loadLeadFields } from "@/lib/support/orders";
import type { TicketReason } from "@/lib/support/tickets";
import { fetchAttachmentBytes } from "@/lib/support/media-fetch";
import type { SupportAttachment } from "@/lib/support/ingest";

export type PipelineInput = {
  scope: ToolScope;
  channel: string;
  customerName: string | null;
  cfg: AiConfig;
  /** Earlier messages, oldest first. */
  history: Pick<SupportMessage, "direction" | "body" | "type">[];
  /** The customer's unanswered messages (merged into one turn), oldest first. */
  pending: Pick<SupportMessage, "body" | "type" | "attachments">[];
  /** Test Arena only: photos uploaded in the sandbox, passed in memory (never stored). */
  inlineImages?: InlineImage[];
};

export type InlineImage = { mime: string; data: string };

export type PipelineResult =
  | { kind: "reply"; text: string; images: string[]; videos: string[]; handoff: string | null; provider: string; model: string; guardrail: number[] | null; handoffCategory?: TicketReason | null; ticketCreated?: boolean; orderId?: string | null }
  | { kind: "pause"; reason: "UNKNOWN_IMAGE"; note: string };

// search_catalog, get_price, lead details, quote and order can all happen in one turn.
const MAX_ROUNDS = 7;
const MAX_REPLY_CHARS = 1800;

function attachmentsOf(m: Pick<SupportMessage, "attachments">): SupportAttachment[] {
  return Array.isArray(m.attachments) ? (m.attachments as SupportAttachment[]) : [];
}

/** Vision step: does a customer photo match a catalog item? (brief §4.2 unknown-image rule) */
async function recognizeImages(input: PipelineInput, images: Array<SupportAttachment | InlineImage>): Promise<{ matched: string[]; unknown: string[] } | null> {
  const chain = await resolveCandidates("vision", input.scope.organizationId, input.scope.socialAccountId);
  if (!chain.length) return null;
  const items = await prisma.catalogItem.findMany({ where: catalogScope(input.scope), select: { id: true, name: true }, orderBy: { sortOrder: "asc" }, take: 80 });
  const matched: string[] = [];
  const unknown: string[] = [];
  for (const att of images.slice(0, 2)) {
    const bytes = "data" in att ? att : await fetchAttachmentBytes(input.scope.socialAccountId, att);
    if (!bytes) {
      unknown.push("a photo that could not be opened");
      continue;
    }
    const list = items.map((i) => `${i.id}: ${i.name}`).join("\n") || "(the catalog is empty)";
    const { response } = await generateWith(chain, { organizationId: input.scope.organizationId, conversationId: input.scope.conversationId, task: "vision", sandbox: input.scope.sandbox }, {
      system: 'You match customer photos to a shop catalog. Answer with JSON only: {"match_id": "<catalog id or null>", "description": "<one short sentence>"}. Use null unless the photo clearly shows one of the listed items.',
      messages: [{ role: "user", content: [{ type: "image", mime: bytes.mime, data: bytes.data }, { type: "text", text: "Catalog:\n" + list }] }],
      maxTokens: 400,
    });
    let parsed: { match_id?: unknown; description?: unknown } = {};
    try {
      parsed = JSON.parse((/\{[\s\S]*\}/.exec(response.text) ?? ["{}"])[0]);
    } catch {
      parsed = {};
    }
    const description = typeof parsed.description === "string" ? parsed.description.slice(0, 300) : "a photo";
    const item = typeof parsed.match_id === "string" ? items.find((i) => i.id === parsed.match_id) : undefined;
    if (item) matched.push(`[The customer sent a photo that matches catalog item "${item.name}" (id ${item.id}). Photo: ${description}. A photo does not show the exact size, weight or GSM: ask for those before giving a price.]`);
    else unknown.push(description);
  }
  return { matched, unknown };
}

function historyMessages(history: PipelineInput["history"]): AiMessage[] {
  const out: ({ role: "user"; content: string } | { role: "assistant"; text: string })[] = [];
  for (const m of history) {
    const text = (m.body ?? "").trim() || `[${m.type}]`;
    const role = m.direction === "IN" ? "user" : "assistant";
    const last = out[out.length - 1];
    if (last && last.role === "user" && role === "user") last.content = `${last.content}\n${text}`;
    else if (last && last.role === "assistant" && role === "assistant") last.text = `${last.text}\n${text}`;
    else {
      out.push(role === "user" ? { role: "user", content: text } : { role: "assistant", text });
    }
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out as AiMessage[];
}

/**
 * The reply pipeline (spec §5.2–5.3): language detection, optional vision step, tool-calling loop with routing
 * and fallback, then the price guardrail. Sends nothing itself; the caller sends the result.
 */
export async function runAiPipeline(input: PipelineInput): Promise<PipelineResult> {
  const { settings, profile } = input.cfg;
  const customerText = input.pending.map((m) => (m.body ?? "").trim()).filter(Boolean).join("\n");
  const language = detectLanguage(customerText || input.history.filter((m) => m.direction === "IN").map((m) => m.body ?? "").join(" "));

  // Describe non-text content for the model.
  const notes: string[] = [];
  const images: Array<SupportAttachment | InlineImage> = [...(input.inlineImages ?? [])];
  for (const m of input.pending) {
    for (const a of attachmentsOf(m)) {
      if (a.kind === "image") images.push(a);
      else if (a.kind === "audio" || a.kind === "video") notes.push(`[The customer sent a ${a.kind} message you cannot open. Politely ask them to type their question.]`);
      else if (a.kind === "location") notes.push(`[The customer shared a location: ${a.name ?? "unknown"}]`);
      else if (a.kind === "file") notes.push(`[The customer sent a file${a.name ? ` (${a.name})` : ""} you cannot open.]`);
    }
  }
  if (images.length) {
    const seen = await recognizeImages(input, images).catch((e) => {
      console.warn("[ai] vision failed", e instanceof Error ? e.message : e);
      return null;
    });
    const unknown = seen ? seen.unknown : images.map(() => "a photo");
    if (seen) notes.push(...seen.matched);
    if (unknown.length) {
      if (settings.unknownImageAction === "PAUSE_TICKET") return { kind: "pause", reason: "UNKNOWN_IMAGE", note: unknown.join("; ") };
      if (settings.unknownImageAction === "CUSTOM") {
        return { kind: "reply", text: settings.unknownImageMessage?.trim() || HANDOFF_MESSAGE[language], images: [], videos: [], handoff: null, provider: "template", model: "unknown-image message", guardrail: null };
      }
      notes.push(`[The customer sent a photo that does not match any catalog item (${unknown.join("; ")}). Ask what they are looking for. Do not guess a product or a price.]`);
    }
  }

  const userContent: AiContentPart[] = [{ type: "text", text: [customerText, ...notes].filter(Boolean).join("\n") || "[The customer sent a message without text]" }];
  const messages: AiMessage[] = [...historyMessages(input.history), { role: "user", content: userContent }];
  // The API requires alternating turns: fold a trailing user history turn into the new one.
  if (messages.length >= 2 && messages[messages.length - 2].role === "user") {
    const prev = messages.splice(messages.length - 2, 1)[0] as { content: string };
    userContent[0] = { type: "text", text: `${prev.content}\n${(userContent[0] as { text: string }).text}` };
  }

  const system = buildSystemPrompt({ settings, profile, channel: input.channel, language, timezone: input.cfg.timezone, customerName: input.customerName });
  const leadFields = await loadLeadFields(input.scope.organizationId);
  const tools = toolDefs(settings, leadFields);
  const state = newToolState(profile, leadFields, [
    ...input.history.map((m) => ({ from: m.direction === "IN" ? ("customer" as const) : ("us" as const), text: m.body ?? "" })),
    { from: "customer" as const, text: customerText },
  ]);
  let chain: AiCandidate[] = await resolveCandidates("chat_reply", input.scope.organizationId, input.scope.socialAccountId);
  let text = "";
  let used: AiCandidate | null = null;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { response, candidate } = await generateWith(chain, { organizationId: input.scope.organizationId, conversationId: input.scope.conversationId, task: "chat_reply", sandbox: input.scope.sandbox }, { system, messages, tools, maxTokens: 2048 });
    used = candidate;
    // Stay on the provider that answered (its raw content replays best), keep the other as fallback.
    chain = [candidate, ...chain.filter((c) => c !== candidate)];
    if (response.stopReason === "refusal") {
      state.handoff = state.handoff ?? "The AI model declined to answer";
      text = "";
      break;
    }
    if (!response.toolCalls.length || round === MAX_ROUNDS - 1) {
      text = response.text;
      break;
    }
    messages.push({ role: "assistant", text: response.text, toolCalls: response.toolCalls, raw: response.raw });
    const results = [];
    for (const call of response.toolCalls) {
      const r = await runTool(call.name, call.args, input.scope, settings, profile, state);
      results.push({ id: call.id, name: call.name, ...r });
    }
    messages.push({ role: "tool", results });
  }

  text = text.trim();
  let guardrail: number[] | null = null;
  const allowed = expandAllowed(state.prices, state.charges);
  for (const n of state.exact) allowed.add(Math.round(n * 100) / 100);
  // An order was placed: the owner's confirmation template (amounts computed in code) replaces the model's text.
  if (state.orderConfirmation) text = state.orderConfirmation;
  const bad = state.orderConfirmation ? [] : unverifiedAmounts(text, allowed);
  if (bad.length) {
    guardrail = bad;
    text = SAFE_PRICE_MESSAGE[language];
    state.handoff = state.handoff ?? "AI reply mentioned an unverified price";
    state.handoffCategory = state.handoffCategory ?? "AI_UNANSWERED";
    state.images = [];
    state.videos = [];
  }
  if (!text) {
    text = HANDOFF_MESSAGE[language];
    state.handoff = state.handoff ?? "The AI had no answer";
    state.handoffCategory = state.handoffCategory ?? "AI_UNANSWERED";
  }
  if (text.length > MAX_REPLY_CHARS && !state.orderConfirmation) text = text.slice(0, MAX_REPLY_CHARS - 1).trimEnd() + "…";
  const handoffCategory = state.handoff ? (state.handoffCategory ?? (guardrail || !used ? "AI_UNANSWERED" : "HUMAN_REQUEST")) : null;
  return { kind: "reply", text, images: state.images, videos: state.videos, handoff: state.handoff, provider: used?.label ?? "", model: used?.model ?? "", guardrail, handoffCategory, ticketCreated: state.ticketCreated, orderId: state.orderId };
}
