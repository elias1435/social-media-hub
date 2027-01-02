import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSystemAdmin } from "@/lib/ai/admin";
import { inviteUser } from "@/lib/invitations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

// POST { name, email, roleId }: invites a person into this company. Returns the link, also when the email could not be sent.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/admin/companies/[id]/invitations">) {
  const admin = await requireSystemAdmin();
  if (!admin) return fail("Only system administrators can invite people here.", 403);
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const result = await inviteUser({ organizationId: id, invitedById: admin.userId, name: body?.name, email: body?.email, roleId: body?.roleId }, { keepWithoutEmail: true });
  return result.ok ? NextResponse.json(result, { status: 201 }) : fail(result.error, result.status);
}

// DELETE { invitationId }: cancels an invitation that was not accepted yet, so its link stops working.
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/admin/companies/[id]/invitations">) {
  const admin = await requireSystemAdmin();
  if (!admin) return fail("Only system administrators can cancel invitations here.", 403);
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const invitationId = typeof body?.invitationId === "string" ? body.invitationId : "";
  const { count } = await prisma.userInvitation.deleteMany({ where: { id: invitationId, organizationId: id, acceptedAt: null } });
  if (!count) return fail("Invitation not found", 404);
  await prisma.activityLog.create({ data: { organizationId: id, actorUserId: admin.userId, action: "INVITATION_CANCELLED", entityType: "UserInvitation", entityId: invitationId } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
