import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { generateWith, resolveCandidates, type AiCandidate } from "@/lib/ai/router";
import type { AiContentPart, AiMessage, AiToolDef } from "@/lib/ai/types";
import { MAX_CATALOG_ITEMS, parseCatalogInput } from "@/lib/support/catalog";
import { appendFaq, knowledgeChecklist, PROFILE_MONEY_FIELDS, PROFILE_TEXT_FIELDS, updateProfileFields, type ScopeRef } from "@/lib/support/knowledge";

/** Attachment for one trainer message, kept in memory only (never stored). */
export type TrainerFile = { kind: "image"; mime: string; data: string; name: string } | { kind: "pdf"; data: string; name: string } | { kind: "text"; text: string; name: string };

export type TrainerChange = { type: "profile" | "faq" | "catalog"; summary: string };

const HISTORY = 30;
const MAX_ROUNDS = 5;

const CHECKLIST_LABELS: Record<string, string> = {
  businessName: "Business name",
  services: "Services/products with prices (catalog)",
  payment: "Payment methods",
  phone: "Business phone",
  hours: "Opening hours",
  refund: "Return/refund policy",
  emoji: "Whether replies may use emoji",
};

const profileProps: Record<string, { type: "string" | "number" | "boolean"; description: string }> = {
  businessName: { type: "string", description: "Business name" },
  phone: { type: "string", description: "Business phone number" },
  paymentMethods: { type: "string", description: "Payment methods, e.g. bKash, Nagad, cash on delivery" },
  openingHours: { type: "string", description: "Opening hours" },
  deliveryChargeInside: { type: "number", description: "Delivery charge inside the city, in taka" },
  deliveryChargeOutside: { type: "number", description: "Delivery charge outside the city, in taka" },
  deliveryZonesNote: { type: "string", description: "Delivery areas and delivery times" },
  deliveryPolicy: { type: "string", description: "Delivery policy" },
  refundPolicy: { type: "string", description: "Return / refund policy" },
  servicesSummary: { type: "string", description: "Overview of what the business sells (no prices)" },
  tone: { type: "string", description: "How replies should sound, e.g. friendly, uses 'apni'" },
  useEmoji: { type: "boolean", description: "true if customer replies may use a few emoji" },
  customInstructions: { type: "string", description: "Other standing instructions for the customer-reply AI (full replacement text)" },
};

const TOOLS: AiToolDef[] = [
  {
    name: "update_business_info",
    description: "Save business facts the owner stated. Only include fields the owner actually gave. Text fields replace the old value, so merge with the current value yourself when adding to it.",
    parameters: { type: "object", properties: profileProps },
  },
  {
    name: "add_faq",
    description: "Save a question and answer the AI may use with customers (anything that is not a profile field or a product).",
    parameters: { type: "object", properties: { question: { type: "string" }, answer: { type: "string" } }, required: ["question", "answer"] },
  },
  {
    name: "add_catalog_items",
    description: "Add products/services with the exact prices the owner gave (in taka). Never invent or estimate a price.",
    parameters: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: { type: "object", properties: { name: { type: "string" }, price: { type: "number" }, old_price: { type: "number" }, details: { type: "string" } }, required: ["name", "price"] },
        },
      },
      required: ["items"],
    },
  },
];

function systemPrompt(checklist: Awaited<ReturnType<typeof knowledgeChecklist>>, profileFaq: string) {
  const known = checklist.items.map((i) => `- ${CHECKLIST_LABELS[i.key]}: ${i.done ? "known (" + (i.value || "set") + ")" : "MISSING"}`).join("\n");
  return [
    "You are the setup assistant inside a customer-support tool. You talk with the business OWNER (not a customer) and help them teach the customer-reply AI about their business.",
    "When the owner states facts, save them with the tools straight away, then confirm in one short line what you saved.",
    "After that, ask for the next MISSING item from the checklist below, one item at a time, with a short example answer. When everything is known, say so and suggest testing in the phone preview on the left.",
    "Rules: save only what the owner said or what is clearly written in an attached file. Never invent prices, policies or details. Ask when something is unclear (e.g. which price belongs to which product).",
    "Reply in the owner's language and script (Bangla, Banglish or English). Keep replies short.",
    "",
    "Checklist (current state):",
    known,
    `Catalog items: ${checklist.catalogCount}.`,
    profileFaq ? "\nCurrent FAQ (for reference, do not repeat entries):\n" + profileFaq.slice(0, 3000) : "",
  ].join("\n");
}

async function runTrainerTool(name: string, args: Record<string, unknown>, scope: ScopeRef, changes: TrainerChange[]) {
  if (name === "update_business_info") {
    const allowed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(args)) if (k in PROFILE_TEXT_FIELDS || (PROFILE_MONEY_FIELDS as readonly string[]).includes(k) || k === "useEmoji") allowed[k] = v;
    const r = await updateProfileFields(scope, allowed);
    if ("error" in r) return { content: JSON.stringify({ saved: false, error: r.error }), isError: true };
    changes.push({ type: "profile", summary: r.written.join(", ") });
    return { content: JSON.stringify({ saved: r.written }) };
  }
  if (name === "add_faq") {
    const r = await appendFaq(scope, String(args.question ?? ""), String(args.answer ?? ""));
    if ("error" in r) return { content: JSON.stringify({ saved: false, error: r.error }), isError: true };
    changes.push({ type: "faq", summary: String(args.question ?? "").slice(0, 80) });
    return { content: JSON.stringify({ saved: true }) };
  }
  if (name === "add_catalog_items") {
    const list = Array.isArray(args.items) ? args.items.slice(0, 50) : [];
    const count = await prisma.catalogItem.count({ where: { organizationId: scope.organizationId } });
    const added: string[] = [];
    const errors: string[] = [];
    for (const raw of list) {
      if (count + added.length >= MAX_CATALOG_ITEMS) {
        errors.push("catalog limit reached");
        break;
      }
      const it = (raw ?? {}) as Record<string, unknown>;
      const parsed = parseCatalogInput({ name: it.name, price: it.price, ...(it.old_price != null ? { oldPrice: it.old_price } : {}), ...(it.details ? { details: it.details } : {}) });
      if ("error" in parsed) {
        errors.push(`${String(it.name ?? "?")}: ${parsed.error}`);
        continue;
      }
      const exists = await prisma.catalogItem.findFirst({ where: { organizationId: scope.organizationId, socialAccountId: scope.socialAccountId, name: parsed.data.name as string }, select: { id: true } });
      if (exists) await prisma.catalogItem.update({ where: { id: exists.id }, data: parsed.data });
      else await prisma.catalogItem.create({ data: { ...(parsed.data as object), organizationId: scope.organizationId, socialAccountId: scope.socialAccountId } as Prisma.CatalogItemUncheckedCreateInput });
      added.push(`${parsed.data.name} ৳${Number(parsed.data.price)}`);
    }
    if (added.length) changes.push({ type: "catalog", summary: added.join(", ").slice(0, 200) });
    return { content: JSON.stringify({ saved: added, errors }), isError: !added.length && errors.length > 0 };
  }
  return { content: JSON.stringify({ error: "Unknown tool" }), isError: true };
}

function fileParts(file: TrainerFile | null): AiContentPart[] {
  if (!file) return [];
  if (file.kind === "image") return [{ type: "image", mime: file.mime, data: file.data }, { type: "text", text: `[Attached image: ${file.name}]` }];
  if (file.kind === "pdf") return [{ type: "document", mime: "application/pdf", data: file.data, name: file.name }, { type: "text", text: `[Attached PDF: ${file.name}]` }];
  return [{ type: "text", text: `[Attached file ${file.name}]\n${file.text.slice(0, 20000)}` }];
}

/** One trainer turn: stores the owner's message, runs the setup assistant with its tools, stores the answer. */
export async function runTrainer(scope: ScopeRef, text: string, file: TrainerFile | null): Promise<{ reply: string; changes: TrainerChange[] }> {
  const chain: AiCandidate[] = await resolveCandidates("chat_reply", scope.organizationId, scope.socialAccountId);
  if (!chain.length) throw new Error("No AI provider is ready. A system administrator must add one in Settings → AI providers.");
  const where = { organizationId: scope.organizationId, socialAccountId: scope.socialAccountId };
  const past = (await prisma.trainerMessage.findMany({ where, orderBy: { createdAt: "desc" }, take: HISTORY })).reverse();
  const ownerBody = (text.trim() || "(sent a file)") + (file ? `\n[attached: ${file.name}]` : "");
  await prisma.trainerMessage.create({ data: { ...where, role: "owner", body: ownerBody.slice(0, 8000) } });

  const messages: AiMessage[] = [];
  for (const m of past) {
    const role = m.role === "owner" ? "user" : "assistant";
    const last = messages[messages.length - 1];
    if (last && last.role === role) {
      if (last.role === "user") last.content = `${last.content as string}\n${m.body}`;
      else last.text = `${last.text ?? ""}\n${m.body}`;
    } else messages.push(role === "user" ? { role: "user", content: m.body } : { role: "assistant", text: m.body });
  }
  while (messages.length && messages[0].role !== "user") messages.shift();
  const content: AiContentPart[] = [{ type: "text", text: text.trim() || "Please read the attached file and save what is useful." }, ...fileParts(file)];
  if (messages.length && messages[messages.length - 1].role === "user") {
    const prev = messages.pop() as { content: string };
    content.unshift({ type: "text", text: prev.content });
  }
  messages.push({ role: "user", content });

  const changes: TrainerChange[] = [];
  let reply = "";
  let candidates = chain;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const checklist = await knowledgeChecklist(scope);
    const profile = await prisma.businessProfile.findFirst({ where, select: { faq: true } });
    const { response, candidate } = await generateWith(candidates, { organizationId: scope.organizationId, task: "chat_reply", sandbox: true }, { system: systemPrompt(checklist, profile?.faq ?? ""), messages, tools: TOOLS, maxTokens: 2048 });
    candidates = [candidate, ...candidates.filter((c) => c !== candidate)];
    if (!response.toolCalls.length || round === MAX_ROUNDS - 1) {
      reply = response.text.trim();
      break;
    }
    messages.push({ role: "assistant", text: response.text, toolCalls: response.toolCalls, raw: response.raw });
    const results = [];
    for (const call of response.toolCalls) results.push({ id: call.id, name: call.name, ...(await runTrainerTool(call.name, call.args, scope, changes)) });
    messages.push({ role: "tool", results });
  }
  reply = reply || (changes.length ? "Saved." : "Sorry, I could not process that. Please try again.");
  await prisma.trainerMessage.create({ data: { ...where, role: "assistant", body: reply.slice(0, 8000) } });
  return { reply, changes };
}
