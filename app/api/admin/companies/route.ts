import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSystemAdmin } from "@/lib/ai/admin";
import { companyNameTaken, createCompany, readCompanyName } from "@/lib/companies";
import { inviteUser, readInvitee } from "@/lib/invitations";
import { isModuleKey } from "@/lib/modules/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

// POST { name, modules: string[], manager?: { name, email } }: creates a company and invites its first manager.
export async function POST(req: NextRequest) {
  const admin = await requireSystemAdmin();
  if (!admin) return fail("Only system administrators can create companies.", 403);
  const body = await req.json().catch(() => null);
  const name = readCompanyName(body?.name);
  if (!name) return fail("Enter a company name of 2 to 120 characters.");
  const modules: unknown = body?.modules;
  if (!Array.isArray(modules) || !modules.every(isModuleKey)) return fail("Invalid modules");
  const manager = body?.manager ? readInvitee(body.manager.name, body.manager.email) : null;
  if (body?.manager && !manager) return fail("Enter a valid name and email for the manager.");
  // Check what can be wrong before anything is saved.
  if (manager && (await prisma.user.count({ where: { email: manager.email } }))) return fail("This email already belongs to an existing account. One person can be in one company only.", 409);
  if (await companyNameTaken(name)) return fail("There is already a company with this name.", 409);

  const company = await createCompany({ name, modules, actorUserId: admin.userId });
  if (!manager) return NextResponse.json({ id: company.id, invitation: null }, { status: 201 });
  const role = await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId: company.id, key: "super_admin" } }, select: { id: true } });
  const invitation = await inviteUser({ organizationId: company.id, invitedById: admin.userId, roleId: role.id, ...manager }, { keepWithoutEmail: true });
  return NextResponse.json({ id: company.id, invitation }, { status: 201 });
}
