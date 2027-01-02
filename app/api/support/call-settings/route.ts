import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { encryptToken } from "@/lib/meta-connection";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { missingCallFields, serializeCallSettings, validWssUrl } from "@/lib/support/calls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "calls");
  if (!access) return forbidden();
  const row = await prisma.callSettings.findUnique({ where: { organizationId: access.organizationId } });
  return NextResponse.json({ settings: serializeCallSettings(row), missing: missingCallFields(row) });
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// PUT { enabled, providerName, sipWssUrl, sipDomain, username, password?, clearPassword?, callerNumber, recordCalls }
// An empty password keeps the saved one.
export async function PUT(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "calls");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Invalid request");
  const providerName = text(b.providerName, 80);
  const sipWssUrl = text(b.sipWssUrl, 300);
  const sipDomain = text(b.sipDomain, 190).toLowerCase();
  const username = text(b.username, 120);
  const callerNumber = text(b.callerNumber, 20).replace(/[\s-]/g, "");
  const password = typeof b.password === "string" ? b.password : "";
  if (sipWssUrl && !validWssUrl(sipWssUrl)) return fail("The server address must start with wss://");
  if (sipDomain && !/^[a-z0-9.-]+(:\d{1,5})?$/.test(sipDomain)) return fail("The SIP domain looks wrong (example: sip.provider.com)");
  if (callerNumber && !/^\+?\d{6,15}$/.test(callerNumber)) return fail("The caller number should be digits only, for example 09612345678 or +8809612345678");
  if (password.length > 200) return fail("The password is too long");

  const existing = await prisma.callSettings.findUnique({ where: { organizationId: access.organizationId } });
  const passwordCiphertext = password ? encryptToken(password) : b.clearPassword ? null : existing?.passwordCiphertext ?? null;
  const data = {
    providerName: providerName || null,
    sipWssUrl: sipWssUrl || null,
    sipDomain: sipDomain || null,
    username: username || null,
    callerNumber: callerNumber || null,
    passwordCiphertext,
    recordCalls: Boolean(b.recordCalls),
    enabled: Boolean(b.enabled),
    updatedById: access.userId,
    // A changed server invalidates the last test.
    ...(existing?.sipWssUrl !== (sipWssUrl || null) ? { lastTestOk: null, lastTestAt: null, lastTestError: null } : {}),
  };
  const missing = missingCallFields({ ...(existing ?? {}), ...data } as Parameters<typeof missingCallFields>[0]);
  if (data.enabled && missing.length) return fail("Fill in all phone line details before switching calls on");
  const saved = await prisma.callSettings.upsert({ where: { organizationId: access.organizationId }, update: data, create: { ...data, organizationId: access.organizationId } });
  await prisma.activityLog
    .create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_CALL_SETTINGS_UPDATED", entityType: "CallSettings", entityId: access.organizationId, details: { enabled: data.enabled, providerName: data.providerName, passwordChanged: Boolean(password) || Boolean(b.clearPassword) } } })
    .catch(() => null);
  return NextResponse.json({ settings: serializeCallSettings(saved), missing: missingCallFields(saved) });
}
