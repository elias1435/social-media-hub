import { hasModule } from "@/lib/modules/server";
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findVisibleConversation, getSupportAccess } from "@/lib/support/permissions";
import { conversationListInclude, serializeConversation } from "@/lib/support/serialize";
import { fail, forbidden } from "@/lib/support/http";
import { notifyWorkspaceUser } from "@/lib/notifications";
import { hasOrgPermission } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function detail(id: string, organizationId: string) {
  const c = await prisma.supportConversation.findUniqueOrThrow({
    where: { id },
    include: { ...conversationListInclude, notes: { include: { author: { select: { name: true, email: true } } }, orderBy: { createdAt: "desc" }, take: 50 } },
  });
  return {
    ...serializeConversation(c),
    contactAddress: c.contactAddress,
    contactProfileUrl: c.contactProfileUrl,
    aiPausedAt: c.aiPausedAt?.toISOString() ?? null,
    aiReplyCount: c.aiReplyCount,
    createdAt: c.createdAt.toISOString(),
    notes: c.notes.map((n) => ({ id: n.id, text: n.text, author: n.author.name || n.author.email, createdAt: n.createdAt.toISOString() })),
    organizationId,
  };
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/support/conversations/[id]">) {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const conv = await findVisibleConversation(access, id);
  if (!conv) return fail("Conversation not found", 404);
  const [members, tags] = await Promise.all([
    prisma.membership.findMany({ where: { organizationId: access.organizationId, user: { status: "ACTIVE" } }, select: { user: { select: { id: true, name: true, email: true } } } }),
    prisma.supportTag.findMany({ where: { organizationId: access.organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true, color: true } }),
  ]);
  const { organizationId: _org, ...conversation } = await detail(id, access.organizationId);
  void _org;
  return NextResponse.json({
    conversation,
    assignees: members.map((m) => ({ id: m.user.id, name: m.user.name || m.user.email })),
    tags,
  });
}

// PATCH { assignedToId?, status?, aiEnabled?, contactName?, contactPhone?, contactAddress?, tagIds? }
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/support/conversations/[id]">) {
  const access = await getSupportAccess();
  if (!access?.canReply) return forbidden();
  const { id } = await ctx.params;
  const conv = await findVisibleConversation(access, id);
  if (!conv) return fail("Conversation not found", 404);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Invalid request");

  const data: Prisma.SupportConversationUpdateInput = {};
  let newAssignee: string | null | undefined;
  if ("assignedToId" in body) {
    const target = body.assignedToId === null || body.assignedToId === "" ? null : String(body.assignedToId);
    if (target) {
      const member = await prisma.membership.findFirst({ where: { organizationId: access.organizationId, userId: target, user: { status: "ACTIVE" } }, select: { userId: true } });
      if (!member) return fail("That person is not an active member of this workspace");
      if (!(await hasOrgPermission(target, access.organizationId, "support.inbox.view"))) return fail("That person cannot view the Support Inbox");
    }
    data.assignedTo = target ? { connect: { id: target } } : { disconnect: true };
    newAssignee = target;
  }
  if ("status" in body) {
    if (!["OPEN", "RESOLVED"].includes(body.status)) return fail("Invalid status");
    data.status = body.status;
  }
  if ("aiEnabled" in body) {
    if (typeof body.aiEnabled !== "boolean") return fail("Invalid AI switch");
    if (body.aiEnabled && !(await hasModule(access.organizationId, "ai_care"))) return fail("AI Customer Care is switched off for your company.", 403);
    data.aiEnabled = body.aiEnabled;
    // Re-enabling from the inbox clears any pause (human takeover, reply limit…).
    if (body.aiEnabled) Object.assign(data, { aiPausedReason: null, aiPausedAt: null, aiResumeAt: null, aiAllowedExistingAt: new Date() });
  }
  for (const field of ["contactName", "contactPhone", "contactAddress"] as const) {
    if (field in body) {
      if (body[field] !== null && typeof body[field] !== "string") return fail("Invalid " + field);
      const value = body[field] === null ? null : String(body[field]).trim().slice(0, field === "contactAddress" ? 1000 : 120);
      if (field === "contactPhone" && value && !/^\+?[0-9 ()-]{6,20}$/.test(value)) return fail("Invalid phone number");
      data[field] = value || null;
    }
  }
  if ("tagIds" in body) {
    if (!Array.isArray(body.tagIds) || body.tagIds.length > 15) return fail("Invalid tags");
    const ids = body.tagIds.map(String);
    const valid = await prisma.supportTag.findMany({ where: { organizationId: access.organizationId, id: { in: ids } }, select: { id: true } });
    await prisma.$transaction([
      prisma.supportConversationTag.deleteMany({ where: { conversationId: id } }),
      prisma.supportConversationTag.createMany({ data: valid.map((t) => ({ conversationId: id, tagId: t.id })) }),
    ]);
    data.updatedAt = new Date();
  }
  if (Object.keys(data).length) await prisma.supportConversation.update({ where: { id }, data });

  if (newAssignee !== undefined && newAssignee !== conv.assignedToId) {
    await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_CONVERSATION_ASSIGNED", entityType: "SupportConversation", entityId: id, details: { assignedToId: newAssignee } } }).catch(() => null);
    if (newAssignee && newAssignee !== access.userId) {
      await notifyWorkspaceUser({ organizationId: access.organizationId, userId: newAssignee, title: "Conversation assigned to you", description: (conv.contactName || "A customer") + " on " + conv.channel.toLowerCase(), href: "/support/inbox?c=" + id }).catch(() => null);
    }
  }
  if ("aiEnabled" in body) {
    await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: body.aiEnabled ? "SUPPORT_AI_ENABLED_FOR_CONVERSATION" : "SUPPORT_AI_DISABLED_FOR_CONVERSATION", entityType: "SupportConversation", entityId: id } }).catch(() => null);
  }
  const { organizationId: _org, ...conversation } = await detail(id, access.organizationId);
  void _org;
  return NextResponse.json({ conversation });
}
