import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sendWorkspaceEmail } from "@/lib/mail";

type Input = { organizationId: string; invitedById: string; name: unknown; email: unknown; roleId: unknown };
type Options = {
  /** Keep the invitation when the email cannot be sent, so the caller can hand over the link another way. */
  keepWithoutEmail?: boolean;
};
type Result = { ok: true; url: string; emailed: boolean } | { ok: false; error: string; status: number };

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function readInvitee(name: unknown, email: unknown): { name: string; email: string } | null {
  const n = typeof name === "string" ? name.trim() : "";
  const e = typeof email === "string" ? email.trim().toLowerCase() : "";
  return n && n.length <= 120 && e.length <= 190 && /^\S+@\S+\.\S+$/.test(e) ? { name: n, email: e } : null;
}

/** Invites a new person into a company. They choose their own password through a link that works for seven days. */
export async function inviteUser(input: Input, options: Options = {}): Promise<Result> {
  const invitee = readInvitee(input.name, input.email);
  if (!invitee || typeof input.roleId !== "string" || !input.roleId) return { ok: false, error: "Provide a valid name, email, and role.", status: 400 };
  const { organizationId, roleId } = input as { organizationId: string; roleId: string };
  const [role, existing] = await Promise.all([
    prisma.role.findFirst({ where: { id: roleId, organizationId }, select: { id: true, organization: { select: { name: true, status: true } } } }),
    prisma.user.findUnique({ where: { email: invitee.email }, select: { id: true } }),
  ]);
  if (!role) return { ok: false, error: "Role not found in this company.", status: 404 };
  if (role.organization.status !== "ACTIVE") return { ok: false, error: "This company is suspended.", status: 409 };
  if (existing) return { ok: false, error: "This email already belongs to an existing workspace account.", status: 409 };

  const token = randomBytes(32).toString("base64url");
  const invitation = await prisma.userInvitation.create({
    data: {
      ...invitee,
      roleId,
      organizationId,
      invitedById: input.invitedById,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    },
  });
  const url = new URL("/accept-invite", process.env.AUTH_URL || "https://social.ashikinternational.com");
  url.searchParams.set("token", token);
  let emailed = true;
  try {
    await sendWorkspaceEmail(
      invitee.email,
      "Your Social Media Hub invitation",
      `<p>You have been invited to join ${escapeHtml(role.organization.name)} on Social Media Hub.</p><p><a href="${url.toString()}">Set up your account</a></p><p>This invitation expires in seven days. If you did not expect this invitation, ignore it.</p>`,
    );
  } catch (e) {
    if (!options.keepWithoutEmail) {
      await prisma.userInvitation.delete({ where: { id: invitation.id } }).catch(() => {});
      return { ok: false, error: e instanceof Error ? e.message : "Email delivery failed.", status: 503 };
    }
    emailed = false;
  }
  await prisma.activityLog
    .create({ data: { organizationId, actorUserId: input.invitedById, action: "USER_INVITED", entityType: "UserInvitation", entityId: invitation.id } })
    .catch(() => {});
  return { ok: true, url: url.toString(), emailed };
}
