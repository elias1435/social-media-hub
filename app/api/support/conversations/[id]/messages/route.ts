import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findVisibleConversation, getSupportAccess } from "@/lib/support/permissions";
import { messageSelect, serializeMessage } from "@/lib/support/serialize";
import { fail, forbidden } from "@/lib/support/http";
import { MAX_UPLOAD_BYTES, SendError, sendOnConversation, type OutboundPayload } from "@/lib/support/send";
import { MetaSendError } from "@/lib/support/channels/meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?after=<iso> (polling) | ?before=<iso> (load older). Default: latest 80 messages.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/support/conversations/[id]/messages">) {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const { id } = await ctx.params;
  const conv = await findVisibleConversation(access, id);
  if (!conv) return fail("Conversation not found", 404);
  const after = req.nextUrl.searchParams.get("after");
  const before = req.nextUrl.searchParams.get("before");
  const where: Prisma.SupportMessageWhereInput = { conversationId: id };
  if (after && !Number.isNaN(Date.parse(after))) where.timestamp = { gte: new Date(after) };
  else if (before && !Number.isNaN(Date.parse(before))) where.timestamp = { lt: new Date(before) };
  const rows = await prisma.supportMessage.findMany({ where, select: messageSelect, orderBy: [{ timestamp: "desc" }, { createdAt: "desc" }], take: 80 });
  rows.reverse();
  return NextResponse.json({
    messages: rows.map((m) => serializeMessage(m, access.isSystemAdmin)),
    hasMore: !after && rows.length === 80,
    conversation: { lastInboundAt: conv.lastInboundAt?.toISOString() ?? null, aiEnabled: conv.aiEnabled, aiPausedReason: conv.aiPausedReason, aiTyping: conv.aiTyping, unreadCount: conv.unreadCount },
  });
}

// POST JSON { text } | JSON { template: { name, language, params[], preview } } | multipart { file, caption? }
export async function POST(req: NextRequest, ctx: RouteContext<"/api/support/conversations/[id]/messages">) {
  const access = await getSupportAccess();
  if (!access?.canReply) return forbidden();
  const { id } = await ctx.params;
  const conv = await findVisibleConversation(access, id);
  if (!conv) return fail("Conversation not found", 404);

  let payload: OutboundPayload;
  const type = req.headers.get("content-type") || "";
  if (type.startsWith("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || file.size === 0) return fail("Attach a file");
    if (file.size > MAX_UPLOAD_BYTES) return fail("Files can be up to 8 MB");
    const caption = String(form?.get("caption") ?? "").trim().slice(0, 1000);
    payload = { kind: "file", file, filename: file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120) || "file", caption: caption || undefined };
  } else {
    const body = await req.json().catch(() => null);
    if (body?.template) {
      const t = body.template;
      if (typeof t.name !== "string" || !/^[a-z0-9_]{1,512}$/.test(t.name) || typeof t.language !== "string" || !/^[a-zA-Z_]{2,10}$/.test(t.language)) return fail("Invalid template");
      const params = Array.isArray(t.params) ? t.params.map((x: unknown) => String(x).slice(0, 1000)).slice(0, 20) : [];
      payload = { kind: "template", name: t.name, language: t.language, params, preview: String(t.preview ?? "[template: " + t.name + "]").slice(0, 4000) };
    } else {
      const text = typeof body?.text === "string" ? body.text.trim() : "";
      if (!text) return fail("Write a message first");
      if (text.length > (conv.channel === "WHATSAPP" ? 4096 : 2000)) return fail("Message is too long");
      payload = { kind: "text", text };
    }
  }

  try {
    const sent = await sendOnConversation(conv, payload, { type: "STAFF", userId: access.userId });
    // Replying means the agent has read the conversation.
    await prisma.supportConversation.update({ where: { id }, data: { unreadCount: 0 } });
    await prisma.activityLog
      .create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_MESSAGE_SENT", entityType: "SupportConversation", entityId: id, details: { channel: conv.channel, kind: payload.kind, externalId: sent.externalId } } })
      .catch(() => null);
    return NextResponse.json({ ok: true, messageId: sent.messageId });
  } catch (e) {
    if (e instanceof SendError) return fail(e.message, e.status, e.code ? { code: e.code } : {});
    if (e instanceof MetaSendError) return fail(e.message, 422, { code: e.code, metaCode: e.metaCode });
    return fail(e instanceof Error ? e.message : "Send failed", 502);
  }
}
