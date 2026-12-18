import "server-only";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import type { Prisma } from "@prisma/client";

export const SUPPORT_PERMISSIONS = {
  inboxView: "support.inbox.view",
  inboxReply: "support.inbox.reply",
  aiConfigure: "support.ai.configure",
  leadsManage: "support.leads.manage",
  callsUse: "support.calls.use",
} as const;

export type SupportAccess = {
  userId: string;
  organizationId: string;
  isSystemAdmin: boolean;
  canReply: boolean;
  canConfigure: boolean;
  /** true when this user may see every conversation of the organization (D7). */
  seesAll: boolean;
};

/** Resolves the signed-in user's support access, or null when they lack `permission`. */
export async function getSupportAccess(permission: string = SUPPORT_PERMISSIONS.inboxView): Promise<SupportAccess | null> {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return null;
  if (!(await hasOrgPermission(userId, organizationId, permission))) return null;
  const isSystemAdmin = Boolean(session.user.isSystemAdmin);
  const [canReply, canConfigure, setting] = await Promise.all([
    hasOrgPermission(userId, organizationId, SUPPORT_PERMISSIONS.inboxReply),
    hasOrgPermission(userId, organizationId, SUPPORT_PERMISSIONS.aiConfigure),
    prisma.organizationSetting.findUnique({ where: { organizationId }, select: { inboxVisibility: true } }),
  ]);
  const visibility = setting?.inboxVisibility ?? "ASSIGNED";
  return { userId, organizationId, isSystemAdmin, canReply, canConfigure, seesAll: isSystemAdmin || canConfigure || visibility === "ALL" };
}

/** Prisma filter limiting conversations to the ones this user may see. */
export function visibleConversationWhere(access: SupportAccess): Prisma.SupportConversationWhereInput {
  const base: Prisma.SupportConversationWhereInput = { organizationId: access.organizationId };
  if (access.seesAll) return base;
  return { ...base, OR: [{ assignedToId: access.userId }, { assignedToId: null }] };
}

/** Loads one conversation the user may see, or null (callers answer 404). */
export function findVisibleConversation(access: SupportAccess, id: string) {
  return prisma.supportConversation.findFirst({ where: { AND: [visibleConversationWhere(access), { id }] } });
}
