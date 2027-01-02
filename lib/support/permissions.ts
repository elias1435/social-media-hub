import "server-only";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import { activeModules, hasModule, offChannels } from "@/lib/modules/server";
import type { ModuleKey } from "@/lib/modules/registry";
import type { Prisma, SupportChannel } from "@prisma/client";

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
  /** Channels whose module is off: their chats are hidden. */
  hiddenChannels: SupportChannel[];
};

/** Resolves the signed-in user's support access, or null when they lack `permission` or the company lacks `moduleKey`. */
export async function getSupportAccess(permission: string = SUPPORT_PERMISSIONS.inboxView, moduleKey?: ModuleKey): Promise<SupportAccess | null> {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return null;
  if (!(await hasOrgPermission(userId, organizationId, permission))) return null;
  if (moduleKey && !(await hasModule(organizationId, moduleKey))) return null;
  const isSystemAdmin = Boolean(session.user.isSystemAdmin);
  const [canReply, canConfigure, setting, active] = await Promise.all([
    hasOrgPermission(userId, organizationId, SUPPORT_PERMISSIONS.inboxReply),
    hasOrgPermission(userId, organizationId, SUPPORT_PERMISSIONS.aiConfigure),
    prisma.organizationSetting.findUnique({ where: { organizationId }, select: { inboxVisibility: true } }),
    activeModules(organizationId),
  ]);
  const visibility = setting?.inboxVisibility ?? "ASSIGNED";
  return { userId, organizationId, isSystemAdmin, canReply, canConfigure, seesAll: isSystemAdmin || canConfigure || visibility === "ALL", hiddenChannels: offChannels(active) };
}

/** Prisma filter limiting conversations to the ones this user may see. */
export function visibleConversationWhere(access: SupportAccess): Prisma.SupportConversationWhereInput {
  const base: Prisma.SupportConversationWhereInput = { organizationId: access.organizationId, ...(access.hiddenChannels.length ? { channel: { notIn: access.hiddenChannels } } : {}) };
  if (access.seesAll) return base;
  return { ...base, OR: [{ assignedToId: access.userId }, { assignedToId: null }] };
}

/** Loads one conversation the user may see, or null (callers answer 404). */
export function findVisibleConversation(access: SupportAccess, id: string) {
  return prisma.supportConversation.findFirst({ where: { AND: [visibleConversationWhere(access), { id }] } });
}
