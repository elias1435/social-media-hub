import { supportPlatforms } from "@/lib/modules/server";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { AI_MODES, DEFAULT_AI_SETTINGS, MERGE_WAIT_MAX, MERGE_WAIT_MIN, PHOTO_POLICIES, UNKNOWN_IMAGE_ACTIONS, isModeActive, parseSchedule } from "@/lib/support/ai-config";
import { clampInt, moneyOrNull, resolveScope, textOrNull } from "@/lib/support/ai-scope";
import { monthlySpendUsd } from "@/lib/ai/usage";
import { resolveCandidates } from "@/lib/ai/router";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function view(row: Record<string, unknown> | null) {
  const r = { ...DEFAULT_AI_SETTINGS, ...(row ?? {}) } as Record<string, unknown>;
  return {
    mode: r.mode,
    schedule: parseSchedule(r.schedule),
    mergeWaitSeconds: r.mergeWaitSeconds,
    replyLimitPerCustomer: r.replyLimitPerCustomer,
    humanTakeoverResumeHours: r.humanTakeoverResumeHours ?? null,
    photoPolicy: r.photoPolicy,
    unknownImageAction: r.unknownImageAction,
    unknownImageMessage: r.unknownImageMessage ?? "",
    maxProductsPerReply: r.maxProductsPerReply,
    alwaysMentionDelivery: r.alwaysMentionDelivery,
    productTemplate: r.productTemplate ?? "",
    orderChangeWindowHours: r.orderChangeWindowHours,
    monthlyCostCapUsd: r.monthlyCostCapUsd == null ? null : Number(r.monthlyCostCapUsd),
    onlyNewCustomers: r.onlyNewCustomers !== false,
    newCustomersSince: r.newCustomersSince ?? null,
  };
}

// GET ?scope=org|<accountId>  → settings for that scope (+ whether it has its own row)
// GET ?summary=1             → mode per page/number for the dashboard and inbox header (inbox viewers may read)
export async function GET(req: NextRequest) {
  const summary = req.nextUrl.searchParams.get("summary") === "1";
  const access = await getSupportAccess(summary ? SUPPORT_PERMISSIONS.inboxView : SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const orgId = access.organizationId;
  const timezone = (await prisma.organizationSetting.findUnique({ where: { organizationId: orgId }, select: { timezone: true } }))?.timezone || "Asia/Dhaka";
  if (summary) {
    const [rows, accounts, providers] = await Promise.all([
      prisma.aiSettings.findMany({ where: { organizationId: orgId }, select: { socialAccountId: true, mode: true, schedule: true } }),
      prisma.socialAccount.findMany({ where: { organizationId: orgId, status: "CONNECTED", platform: { in: await supportPlatforms(orgId) } }, select: { id: true, name: true, platform: true }, orderBy: { name: "asc" } }),
      resolveCandidates("chat_reply", orgId, null),
    ]);
    const org = rows.find((r) => !r.socialAccountId);
    return NextResponse.json({
      providerReady: providers.length > 0,
      org: { mode: org?.mode ?? "OFF", activeNow: org ? isModeActive(org, timezone) : false },
      accounts: accounts.map((a) => {
        const own = rows.find((r) => r.socialAccountId === a.id);
        const eff = own ?? org;
        return { id: a.id, name: a.name, platform: a.platform, own: Boolean(own), mode: eff?.mode ?? "OFF", activeNow: eff ? isModeActive(eff, timezone) : false };
      }),
    });
  }
  const scope = await resolveScope(orgId, req.nextUrl.searchParams.get("scope"));
  if (!scope) return fail("Unknown page or number", 404);
  const row = await prisma.aiSettings.findFirst({ where: { organizationId: orgId, socialAccountId: scope.socialAccountId }, orderBy: { createdAt: "asc" } });
  const inherited = !row && scope.socialAccountId ? await prisma.aiSettings.findFirst({ where: { organizationId: orgId, socialAccountId: null }, orderBy: { createdAt: "asc" } }) : null;
  const [spend, providers] = await Promise.all([monthlySpendUsd(orgId), resolveCandidates("chat_reply", orgId, scope.socialAccountId)]);
  return NextResponse.json({ settings: view((row ?? inherited) as Record<string, unknown> | null), own: Boolean(row), timezone, monthSpendUsd: spend, providerReady: providers.length > 0 });
}

// PUT { scope, ...fields } — partial updates allowed (the dashboard switch sends only { scope, mode }).
// DELETE ?scope=<accountId> — remove a page/number override (inherit organization settings again).
export async function PUT(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Invalid request");
  const scope = await resolveScope(access.organizationId, b.scope);
  if (!scope) return fail("Unknown page or number", 404);
  const data: Prisma.AiSettingsUncheckedUpdateInput = {};
  if ("mode" in b) {
    if (!AI_MODES.includes(b.mode)) return fail("Invalid AI mode");
    data.mode = b.mode;
  }
  if ("schedule" in b) {
    const slots = parseSchedule(b.schedule);
    if (Array.isArray(b.schedule) && slots.length !== b.schedule.length) return fail("Schedule times must look like 09:00");
    data.schedule = slots.length ? slots : Prisma.DbNull;
  }
  const ints: [string, number, number][] = [
    ["mergeWaitSeconds", MERGE_WAIT_MIN, MERGE_WAIT_MAX],
    ["replyLimitPerCustomer", 1, 200],
    ["maxProductsPerReply", 1, 10],
    ["orderChangeWindowHours", 0, 720],
  ];
  for (const [k, min, max] of ints) {
    if (k in b) {
      const v = clampInt(b[k], min, max);
      if (v === undefined) return fail(`${k} must be between ${min} and ${max}`);
      (data as Record<string, unknown>)[k] = v;
    }
  }
  if ("humanTakeoverResumeHours" in b) {
    if (b.humanTakeoverResumeHours == null || b.humanTakeoverResumeHours === "") data.humanTakeoverResumeHours = null;
    else {
      const v = clampInt(b.humanTakeoverResumeHours, 1, 720);
      if (v === undefined) return fail("Auto-resume must be 1–720 hours");
      data.humanTakeoverResumeHours = v;
    }
  }
  if ("photoPolicy" in b) {
    if (!PHOTO_POLICIES.includes(b.photoPolicy)) return fail("Invalid photo policy");
    data.photoPolicy = b.photoPolicy;
  }
  if ("unknownImageAction" in b) {
    if (!UNKNOWN_IMAGE_ACTIONS.includes(b.unknownImageAction)) return fail("Invalid unknown-image action");
    data.unknownImageAction = b.unknownImageAction;
  }
  if ("unknownImageMessage" in b) data.unknownImageMessage = textOrNull(b.unknownImageMessage, 1000);
  if ("productTemplate" in b) data.productTemplate = textOrNull(b.productTemplate, 1000);
  if ("alwaysMentionDelivery" in b) {
    if (typeof b.alwaysMentionDelivery !== "boolean") return fail("Invalid switch");
    data.alwaysMentionDelivery = b.alwaysMentionDelivery;
  }
  if ("onlyNewCustomers" in b) {
    if (typeof b.onlyNewCustomers !== "boolean") return fail("Invalid switch");
    data.onlyNewCustomers = b.onlyNewCustomers;
  }
  if ("monthlyCostCapUsd" in b) {
    const v = moneyOrNull(b.monthlyCostCapUsd);
    if (v === false) return fail("Cost cap must be a positive number");
    data.monthlyCostCapUsd = v;
  }
  if (data.unknownImageAction === "CUSTOM" && !("unknownImageMessage" in b && data.unknownImageMessage)) {
    const current = await prisma.aiSettings.findFirst({ where: { organizationId: access.organizationId, socialAccountId: scope.socialAccountId }, select: { unknownImageMessage: true } });
    if (!current?.unknownImageMessage) return fail("Write the custom message for unknown photos");
  }

  const existing = await prisma.aiSettings.findFirst({ where: { organizationId: access.organizationId, socialAccountId: scope.socialAccountId }, orderBy: { createdAt: "asc" } });
  let saved;
  if (existing) saved = await prisma.aiSettings.update({ where: { id: existing.id }, data });
  else {
    // A new page override starts as a copy of the organization settings.
    const base = scope.socialAccountId ? await prisma.aiSettings.findFirst({ where: { organizationId: access.organizationId, socialAccountId: null }, orderBy: { createdAt: "asc" } }) : null;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, createdAt, updatedAt, organizationId, socialAccountId, ...copy } = base ?? ({} as Record<string, unknown>);
    saved = await prisma.aiSettings.create({
      data: { ...(copy as object), schedule: (copy as { schedule?: unknown }).schedule ?? Prisma.DbNull, ...(data as object), organizationId: access.organizationId, socialAccountId: scope.socialAccountId } as Prisma.AiSettingsUncheckedCreateInput,
    });
  }
  // The first time AI is turned on, everyone who wrote before now counts as an existing customer.
  if (saved.mode !== "OFF" && !saved.newCustomersSince) saved = await prisma.aiSettings.update({ where: { id: saved.id }, data: { newCustomersSince: new Date() } });
  await prisma.activityLog
    .create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "mode" in b ? "SUPPORT_AI_MODE_CHANGED" : "SUPPORT_AI_SETTINGS_UPDATED", entityType: "AiSettings", entityId: saved.id, details: { scope: scope.socialAccountId ?? "org", fields: Object.keys(data), mode: saved.mode } } })
    .catch(() => null);
  return NextResponse.json({ settings: view(saved as unknown as Record<string, unknown>), own: true });
}

export async function DELETE(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const scope = await resolveScope(access.organizationId, req.nextUrl.searchParams.get("scope"));
  if (!scope?.socialAccountId) return fail("Choose a page or number");
  await prisma.aiSettings.deleteMany({ where: { organizationId: access.organizationId, socialAccountId: scope.socialAccountId } });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_AI_SETTINGS_OVERRIDE_REMOVED", entityType: "SocialAccount", entityId: scope.socialAccountId } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
