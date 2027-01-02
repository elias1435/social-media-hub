import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { DEFAULT_LEAD_FIELDS, loadLeadFields } from "@/lib/support/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = ["text", "number", "phone"];

// GET: the fields the AI collects before an order (defaults until saved).
export async function GET() {
  const access = (await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders")) ?? (await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage, "orders"));
  if (!access) return forbidden();
  const count = await prisma.leadField.count({ where: { organizationId: access.organizationId } });
  return NextResponse.json({ fields: await loadLeadFields(access.organizationId), isDefault: count === 0, defaults: DEFAULT_LEAD_FIELDS });
}

// PUT { fields: [{ key, question, type, required }] } replaces the list (order = array order).
export async function PUT(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const body = await req.json().catch(() => null);
  const raw = Array.isArray(body?.fields) ? body.fields : null;
  if (!raw || !raw.length) return fail("Add at least one field");
  if (raw.length > 15) return fail("At most 15 fields");
  const seen = new Set<string>();
  const fields = [];
  for (const [i, f] of raw.entries()) {
    const key = typeof f?.key === "string" ? f.key.trim().toLowerCase() : "";
    const question = typeof f?.question === "string" ? f.question.trim().slice(0, 300) : "";
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(key)) return fail(`Field ${i + 1}: the key must be 2–40 lowercase letters, digits or _ (starting with a letter)`);
    if (seen.has(key)) return fail(`Field key "${key}" is used twice`);
    if (!question) return fail(`Field "${key}" needs a question`);
    seen.add(key);
    fields.push({ organizationId: access.organizationId, key, question, type: TYPES.includes(f?.type) ? f.type : "text", required: Boolean(f?.required), sortOrder: i });
  }
  await prisma.$transaction([prisma.leadField.deleteMany({ where: { organizationId: access.organizationId } }), prisma.leadField.createMany({ data: fields })]);
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_LEAD_FIELDS_UPDATED", entityType: "LeadField", entityId: access.organizationId, details: { keys: fields.map((f) => f.key) } } }).catch(() => null);
  return NextResponse.json({ fields: await loadLeadFields(access.organizationId), isDefault: false });
}
