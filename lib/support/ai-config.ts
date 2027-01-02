import "server-only";
import type { AiSettings, BusinessProfile, SupportConversation } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { activeModules, offChannels } from "@/lib/modules/server";
import { monthlySpendUsd } from "@/lib/ai/usage";
import { resolveCandidates } from "@/lib/ai/router";
import { isWindowOpen } from "@/lib/support/window";
import { wroteBefore } from "@/lib/support/existing-customer";

export const AI_MODES = ["OFF", "ON", "SCHEDULE"] as const;
export type AiMode = (typeof AI_MODES)[number];
export const PHOTO_POLICIES = ["ALWAYS", "WHEN_ASKED", "NEVER_LINK"] as const;
export const UNKNOWN_IMAGE_ACTIONS = ["PAUSE_TICKET", "ASK", "CUSTOM"] as const;

export type ScheduleSlot = { day: number; from: string; to: string }; // day 0 = Sunday, HH:MM in the org timezone
export const MERGE_WAIT_MIN = 10;
export const MERGE_WAIT_MAX = 40;

/** Defaults used when an organization has never saved AI settings (AI stays OFF until someone turns it on). */
export const DEFAULT_AI_SETTINGS = {
  mode: "OFF",
  schedule: null,
  mergeWaitSeconds: 10,
  replyLimitPerCustomer: 10,
  humanTakeoverResumeHours: null,
  photoPolicy: "WHEN_ASKED",
  unknownImageAction: "PAUSE_TICKET",
  unknownImageMessage: null,
  maxProductsPerReply: 3,
  alwaysMentionDelivery: true,
  productTemplate: null,
  orderChangeWindowHours: 2,
  monthlyCostCapUsd: null,
  onlyNewCustomers: true,
  newCustomersSince: null,
} satisfies Partial<AiSettings>;

export type EffectiveAiSettings = Omit<AiSettings, "id" | "organizationId" | "socialAccountId" | "createdAt" | "updatedAt"> & {
  source: "account" | "org" | "default";
};

export type AiConfig = {
  settings: EffectiveAiSettings;
  profile: BusinessProfile | null;
  timezone: string;
};

/** Page/number settings win over organization settings; each section falls back independently. */
export async function loadAiConfig(organizationId: string, socialAccountId: string | null): Promise<AiConfig> {
  const [settingsRows, profileRows, orgSetting] = await Promise.all([
    prisma.aiSettings.findMany({ where: { organizationId, OR: [{ socialAccountId: null }, ...(socialAccountId ? [{ socialAccountId }] : [])] }, orderBy: { createdAt: "asc" } }),
    prisma.businessProfile.findMany({ where: { organizationId, OR: [{ socialAccountId: null }, ...(socialAccountId ? [{ socialAccountId }] : [])] }, orderBy: { createdAt: "asc" } }),
    prisma.organizationSetting.findUnique({ where: { organizationId }, select: { timezone: true } }),
  ]);
  const acc = socialAccountId ? settingsRows.find((r) => r.socialAccountId === socialAccountId) : undefined;
  const org = settingsRows.find((r) => !r.socialAccountId);
  const row = acc ?? org;
  const settings: EffectiveAiSettings = row
    ? { ...stripIds(row), source: acc ? "account" : "org" }
    : ({ ...DEFAULT_AI_SETTINGS, source: "default" } as EffectiveAiSettings);
  const profile = (socialAccountId && profileRows.find((r) => r.socialAccountId === socialAccountId)) || profileRows.find((r) => !r.socialAccountId) || null;
  return { settings, profile, timezone: orgSetting?.timezone || "Asia/Dhaka" };
}

function stripIds(row: AiSettings) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, organizationId, socialAccountId, createdAt, updatedAt, ...rest } = row;
  return rest;
}

function localParts(now: Date, timezone: string) {
  let tz = timezone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "Asia/Dhaka";
  }
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const toMin = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return m ? Math.min(24 * 60, Number(m[1]) * 60 + Number(m[2])) : -1;
};

export function parseSchedule(raw: unknown): ScheduleSlot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s) => s && Number.isInteger(s.day) && s.day >= 0 && s.day <= 6 && toMin(String(s.from)) >= 0 && toMin(String(s.to)) >= 0)
    .map((s) => ({ day: s.day, from: String(s.from), to: String(s.to) }))
    .slice(0, 50);
}

/** true when the AI may answer right now (mode ON, or SCHEDULE and inside a slot; slots may cross midnight). */
export function isModeActive(settings: Pick<EffectiveAiSettings, "mode" | "schedule">, timezone: string, now = new Date()): boolean {
  if (settings.mode === "ON") return true;
  if (settings.mode !== "SCHEDULE") return false;
  const { day, minutes } = localParts(now, timezone);
  return parseSchedule(settings.schedule).some((s) => {
    const from = toMin(s.from), to = toMin(s.to);
    if (from === to) return false;
    if (from < to) return s.day === day && minutes >= from && minutes < to;
    // e.g. Fri 20:00 → 09:00: covers Fri evening and Sat morning
    return (s.day === day && minutes >= from) || ((s.day + 1) % 7 === day && minutes < to);
  });
}

export type IneligibleReason =
  | "MODE_OFF"
  | "MODULE_OFF"
  | "OUTSIDE_SCHEDULE"
  | "CONVERSATION_OFF"
  | "PAUSED"
  | "REPLY_LIMIT"
  | "WINDOW_CLOSED"
  | "COST_CAP"
  | "NO_PROVIDER"
  | "CHANNEL_UNSUPPORTED"
  | "EXISTING_CUSTOMER"
  | "CUSTOMER_UNVERIFIED";

/**
 * Decides whether the AI may reply on this conversation now (spec §5.2 step 1). Auto-resumes a human takeover
 * pause when the configured number of hours has passed.
 */
export async function checkAiEligibility(conv: SupportConversation, cfg: AiConfig, now = new Date()): Promise<{ ok: true } | { ok: false; reason: IneligibleReason }> {
  if (!["WHATSAPP", "FACEBOOK", "INSTAGRAM"].includes(conv.channel)) return { ok: false, reason: "CHANNEL_UNSUPPORTED" };
  const active = await activeModules(conv.organizationId);
  if (!active.includes("ai_care") || offChannels(active).includes(conv.channel)) return { ok: false, reason: "MODULE_OFF" };
  if (cfg.settings.mode === "OFF") return { ok: false, reason: "MODE_OFF" };
  if (!isModeActive(cfg.settings, cfg.timezone, now)) return { ok: false, reason: "OUTSIDE_SCHEDULE" };
  if (!conv.aiEnabled) return { ok: false, reason: "CONVERSATION_OFF" };
  if (cfg.settings.onlyNewCustomers && !conv.aiAllowedExistingAt) {
    // Customers who wrote before the AI was first turned on stay with the team (Tuvia, 2026-12-23).
    const since = cfg.settings.newCustomersSince;
    const first = await prisma.supportMessage.findFirst({ where: { conversationId: conv.id }, orderBy: { timestamp: "asc" }, select: { timestamp: true } });
    if (!since || !first || first.timestamp < since) {
      await prisma.supportConversation.update({ where: { id: conv.id }, data: { aiEnabled: false } });
      conv.aiEnabled = false;
      return { ok: false, reason: "EXISTING_CUSTOMER" };
    }
    // History may never have been imported: also look in the old WhatsApp inbox / ask Meta, once per chat.
    if (!conv.customerCheckedAt) {
      const seen = await wroteBefore(conv, since);
      if (seen === "EXISTING") {
        await prisma.supportConversation.update({ where: { id: conv.id }, data: { aiEnabled: false } });
        conv.aiEnabled = false;
        return { ok: false, reason: "EXISTING_CUSTOMER" };
      }
      if (seen === "UNKNOWN") return { ok: false, reason: "CUSTOMER_UNVERIFIED" };
      const checkedAt = new Date();
      await prisma.supportConversation.update({ where: { id: conv.id }, data: { customerCheckedAt: checkedAt } });
      conv.customerCheckedAt = checkedAt;
    }
  }
  if (conv.aiPausedReason) {
    const hours = cfg.settings.humanTakeoverResumeHours;
    const resumable = conv.aiPausedReason === "HUMAN_TAKEOVER" && hours && conv.aiPausedAt && conv.aiPausedAt.getTime() + hours * 3600_000 <= now.getTime();
    if (!resumable) return { ok: false, reason: "PAUSED" };
    await prisma.supportConversation.update({ where: { id: conv.id }, data: { aiPausedReason: null, aiPausedAt: null, aiResumeAt: null, aiReplyCount: 0 } });
    conv.aiPausedReason = null;
    conv.aiReplyCount = 0;
  }
  if (!isWindowOpen(conv.lastInboundAt)) return { ok: false, reason: "WINDOW_CLOSED" };
  if (conv.aiReplyCount >= cfg.settings.replyLimitPerCustomer) return { ok: false, reason: "REPLY_LIMIT" };
  const cap = cfg.settings.monthlyCostCapUsd == null ? null : Number(cfg.settings.monthlyCostCapUsd);
  if (cap != null && cap >= 0 && (await monthlySpendUsd(conv.organizationId)) >= cap) return { ok: false, reason: "COST_CAP" };
  if (!(await resolveCandidates("chat_reply", conv.organizationId, conv.socialAccountId)).length) return { ok: false, reason: "NO_PROVIDER" };
  return { ok: true };
}
