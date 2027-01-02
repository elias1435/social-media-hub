import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSystemAdmin } from "@/lib/ai/admin";
import { companyNameTaken, readCompanyName } from "@/lib/companies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

// PATCH { name?, status?: "ACTIVE" | "SUSPENDED" }
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/companies/[id]">) {
  const admin = await requireSystemAdmin();
  if (!admin) return fail("Only system administrators can change companies.", 403);
  const { id } = await ctx.params;
  const company = await prisma.organization.findUnique({ where: { id }, select: { name: true, status: true } });
  if (!company) return fail("Company not found", 404);
  const body = await req.json().catch(() => null);
  const data: { name?: string; status?: "ACTIVE" | "SUSPENDED" } = {};
  if (body?.name !== undefined) {
    const name = readCompanyName(body.name);
    if (!name) return fail("Enter a company name of 2 to 120 characters.");
    if (await companyNameTaken(name, id)) return fail("There is already a company with this name.", 409);
    data.name = name;
  }
  if (body?.status !== undefined) {
    if (body.status !== "ACTIVE" && body.status !== "SUSPENDED") return fail("Invalid status");
    // Suspending a company signs everyone in it out, so it must never lock out the people who run the hub.
    if (body.status === "SUSPENDED" && (await prisma.membership.count({ where: { organizationId: id, user: { isSystemAdmin: true } } }))) return fail("A company with a system administrator in it cannot be suspended.", 409);
    data.status = body.status;
  }
  if (!Object.keys(data).length) return fail("Nothing to change");
  await prisma.$transaction([
    prisma.organization.update({ where: { id }, data }),
    prisma.activityLog.create({ data: { organizationId: id, actorUserId: admin.userId, action: "COMPANY_UPDATED", entityType: "Organization", entityId: id, details: { from: company, to: data } } }),
  ]);
  return NextResponse.json({ ok: true });
}
