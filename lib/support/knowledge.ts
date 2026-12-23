import "server-only";
import type { BusinessProfile, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { moneyOrNull, textOrNull } from "@/lib/support/ai-scope";
import { parseStyleExamples, type StyleExample } from "@/lib/support/ai-prompt";

/** Business profile fields the trainer and the past-chat scan may write, with their size limits. */
export const PROFILE_TEXT_FIELDS: Record<string, number> = {
  businessName: 190,
  phone: 60,
  paymentMethods: 2000,
  openingHours: 2000,
  deliveryPolicy: 4000,
  refundPolicy: 4000,
  servicesSummary: 4000,
  deliveryZonesNote: 2000,
  tone: 190,
  customInstructions: 6000,
};
export const PROFILE_MONEY_FIELDS = ["deliveryChargeInside", "deliveryChargeOutside"] as const;
const MAX_FAQ = 8000;
const MAX_STYLE_EXAMPLES = 12;

export type ScopeRef = { organizationId: string; socialAccountId: string | null };

/** The profile row of exactly this scope (organization or one page/number), or null. */
export function scopedProfile(scope: ScopeRef) {
  return prisma.businessProfile.findFirst({ where: { organizationId: scope.organizationId, socialAccountId: scope.socialAccountId }, orderBy: { createdAt: "asc" } });
}

/** What the AI should answer from (page/number profile, else the organization's). */
export async function effectiveProfile(scope: ScopeRef): Promise<BusinessProfile | null> {
  return (scope.socialAccountId ? await scopedProfile(scope) : null) ?? (await scopedProfile({ ...scope, socialAccountId: null }));
}

async function saveProfile(scope: ScopeRef, data: Prisma.BusinessProfileUpdateInput) {
  const existing = await scopedProfile(scope);
  if (existing) return prisma.businessProfile.update({ where: { id: existing.id }, data });
  // A new page/number override starts as a copy of the organization profile, so nothing known is lost.
  const base = scope.socialAccountId ? await scopedProfile({ ...scope, socialAccountId: null }) : null;
  const copied: Record<string, unknown> = {};
  if (base) for (const [k, v] of Object.entries(base)) if (!["id", "organizationId", "socialAccountId", "createdAt", "updatedAt"].includes(k)) copied[k] = v;
  return prisma.businessProfile.create({ data: { ...copied, ...(data as object), organizationId: scope.organizationId, socialAccountId: scope.socialAccountId } as Prisma.BusinessProfileUncheckedCreateInput });
}

/** Validates and writes profile fields. Returns the field names written, or an error. */
export async function updateProfileFields(scope: ScopeRef, fields: Record<string, unknown>): Promise<{ written: string[] } | { error: string }> {
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (k in PROFILE_TEXT_FIELDS) {
      const text = textOrNull(v, PROFILE_TEXT_FIELDS[k]);
      if (text) data[k] = text;
    } else if ((PROFILE_MONEY_FIELDS as readonly string[]).includes(k)) {
      const n = moneyOrNull(v);
      if (n === false) return { error: `${k} must be a number` };
      if (n != null) data[k] = n;
    } else if (k === "useEmoji" && typeof v === "boolean") {
      data.useEmoji = v;
    }
  }
  if (!Object.keys(data).length) return { error: "Nothing valid to save" };
  await saveProfile(scope, data as Prisma.BusinessProfileUpdateInput);
  return { written: Object.keys(data) };
}

/** Appends one Q/A pair to the FAQ (skips exact duplicates). */
export async function appendFaq(scope: ScopeRef, question: string, answer: string) {
  const q = question.trim().slice(0, 300);
  const a = answer.trim().slice(0, 1000);
  if (!q || !a) return { error: "Question and answer are required" } as const;
  const existing = await scopedProfile(scope);
  const current = existing?.faq?.trim() ?? "";
  const entry = `Q: ${q}\nA: ${a}`;
  if (current.includes(entry)) return { ok: true } as const;
  const next = (current ? current + "\n\n" : "") + entry;
  if (next.length > MAX_FAQ) return { error: "The FAQ is full (8000 characters). Edit it in Support Settings → Business profile." } as const;
  await saveProfile(scope, { faq: next });
  return { ok: true } as const;
}

/** Adds an approved "how our team replies" example (newest kept, max 12). */
export async function addStyleExample(scope: ScopeRef, example: StyleExample) {
  const existing = await scopedProfile(scope);
  const list = parseStyleExamples(existing?.styleExamples).filter((e) => e.customer !== example.customer || e.reply !== example.reply);
  list.push({ customer: example.customer.trim().slice(0, 300), reply: example.reply.trim().slice(0, 600) });
  await saveProfile(scope, { styleExamples: JSON.stringify(list.slice(-MAX_STYLE_EXAMPLES)) });
}

export async function removeStyleExample(scope: ScopeRef, index: number) {
  const existing = await scopedProfile(scope);
  if (!existing) return;
  const list = parseStyleExamples(existing.styleExamples);
  list.splice(index, 1);
  await prisma.businessProfile.update({ where: { id: existing.id }, data: { styleExamples: JSON.stringify(list) } });
}

export type ChecklistKey = "businessName" | "services" | "payment" | "phone" | "hours" | "refund" | "emoji";
export type ChecklistItem = { key: ChecklistKey; done: boolean; value: string };

/** "What the AI knows" card (brief §4.3): known vs missing, in the order the trainer asks. */
export async function knowledgeChecklist(scope: ScopeRef): Promise<{ items: ChecklistItem[]; catalogCount: number; styleCount: number }> {
  const [profile, catalogCount] = await Promise.all([
    effectiveProfile(scope),
    prisma.catalogItem.count({ where: { organizationId: scope.organizationId, active: true, OR: [{ socialAccountId: null }, ...(scope.socialAccountId ? [{ socialAccountId: scope.socialAccountId }] : [])] } }),
  ]);
  const t = (v: string | null | undefined) => v?.trim() ?? "";
  const charges = [profile?.deliveryChargeInside, profile?.deliveryChargeOutside].filter((v) => v != null).map((v) => "৳" + Number(v));
  const services = [catalogCount ? `${catalogCount} catalog items` : "", t(profile?.servicesSummary).slice(0, 80), charges.length ? "delivery " + charges.join(" / ") : ""].filter(Boolean).join(" · ");
  const items: ChecklistItem[] = [
    { key: "businessName", done: Boolean(t(profile?.businessName)), value: t(profile?.businessName) },
    { key: "services", done: catalogCount > 0, value: services },
    { key: "payment", done: Boolean(t(profile?.paymentMethods)), value: t(profile?.paymentMethods).slice(0, 80) },
    { key: "phone", done: Boolean(t(profile?.phone)), value: t(profile?.phone) },
    { key: "hours", done: Boolean(t(profile?.openingHours)), value: t(profile?.openingHours).slice(0, 80) },
    { key: "refund", done: Boolean(t(profile?.refundPolicy)), value: t(profile?.refundPolicy).slice(0, 80) },
    { key: "emoji", done: Boolean(profile), value: profile ? (profile.useEmoji ? "Yes" : "No") : "" },
  ];
  return { items, catalogCount, styleCount: parseStyleExamples(profile?.styleExamples).length };
}
