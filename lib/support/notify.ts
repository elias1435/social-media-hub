import "server-only";
import { prisma } from "@/lib/prisma";
import { notifyWorkspaceUser } from "@/lib/notifications";

/** Notifies the assigned agent, or (unassigned) the people who manage Support AI, about a conversation. */
export async function notifySupportTeam(conv: { id: string; organizationId: string; assignedToId: string | null; contactName: string | null }, title: string, description: string) {
  const href = "/support/inbox?c=" + encodeURIComponent(conv.id);
  let userIds: string[] = conv.assignedToId ? [conv.assignedToId] : [];
  if (!userIds.length) {
    const members = await prisma.membership.findMany({
      where: { organizationId: conv.organizationId, user: { status: "ACTIVE" }, role: { permissions: { some: { permission: { key: { in: ["support.ai.configure", "support.inbox.reply"] } } } } } },
      select: { userId: true, role: { select: { permissions: { select: { permission: { select: { key: true } } } } } } },
      take: 50,
    });
    const managers = members.filter((m) => m.role.permissions.some((p) => p.permission.key === "support.ai.configure"));
    userIds = (managers.length ? managers : members).map((m) => m.userId).slice(0, 10);
  }
  const who = conv.contactName ? ` (${conv.contactName})` : "";
  for (const userId of new Set(userIds)) {
    await notifyWorkspaceUser({ organizationId: conv.organizationId, userId, title, description: description + who, href }).catch(() => null);
  }
}
