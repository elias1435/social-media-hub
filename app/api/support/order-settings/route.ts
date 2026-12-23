import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { DEFAULT_ORDER_TEMPLATE, renderOrderTemplate, TEMPLATE_PLACEHOLDERS } from "@/lib/support/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAMPLE = { ref: "ORD-261224-AB12", customerName: "Rahim", phone: "01712345678", address: "House 5, Road 2, Dhanmondi, Dhaka", lines: [{ name: "Cotton saree", unitPrice: 1450, quantity: 2, lineTotal: 2900 }], subtotal: 2900, deliveryCharge: 60, total: 2960 };

async function view(organizationId: string) {
  const s = await prisma.organizationSetting.findUnique({ where: { organizationId }, select: { orderTemplate: true, waitingAlertMinutes: true, chatSummariesEnabled: true } });
  return {
    orderTemplate: s?.orderTemplate ?? "",
    defaultTemplate: DEFAULT_ORDER_TEMPLATE,
    placeholders: TEMPLATE_PLACEHOLDERS,
    preview: renderOrderTemplate(s?.orderTemplate, SAMPLE),
    waitingAlertMinutes: s?.waitingAlertMinutes ?? null,
    chatSummariesEnabled: s?.chatSummariesEnabled ?? true,
  };
}

export async function GET() {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return forbidden();
  return NextResponse.json(await view(access.organizationId));
}

// PUT { orderTemplate?, waitingAlertMinutes? (null = off, 1–1440), chatSummariesEnabled? }
export async function PUT(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return forbidden();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Invalid request");
  const data: { orderTemplate?: string | null; waitingAlertMinutes?: number | null; chatSummariesEnabled?: boolean } = {};
  if ("orderTemplate" in body) {
    const t = typeof body.orderTemplate === "string" ? body.orderTemplate.trim() : "";
    if (t.length > 3000) return fail("The template is too long (3000 characters max)");
    if (t && !t.includes("{{order_ref}}")) return fail("The template must include {{order_ref}}");
    if (t && !t.includes("{{total}}")) return fail("The template must include {{total}}");
    data.orderTemplate = t || null;
  }
  if ("waitingAlertMinutes" in body) {
    const n = body.waitingAlertMinutes == null || body.waitingAlertMinutes === "" ? null : Math.floor(Number(body.waitingAlertMinutes));
    if (n != null && (!Number.isFinite(n) || n < 1 || n > 1440)) return fail("Waiting alert must be 1–1440 minutes, or off");
    data.waitingAlertMinutes = n;
  }
  if ("chatSummariesEnabled" in body) data.chatSummariesEnabled = Boolean(body.chatSummariesEnabled);
  await prisma.organizationSetting.upsert({ where: { organizationId: access.organizationId }, create: { organizationId: access.organizationId, ...data }, update: data });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_ORDER_SETTINGS_UPDATED", entityType: "OrganizationSetting", entityId: access.organizationId, details: { fields: Object.keys(data) } } }).catch(() => null);
  return NextResponse.json(await view(access.organizationId));
}
