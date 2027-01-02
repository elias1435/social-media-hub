import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { loadAiConfig } from "@/lib/support/ai-config";
import { runAiPipeline, type InlineImage } from "@/lib/support/ai-pipeline";
import { AiProviderError } from "@/lib/ai/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_MESSAGES = 40;
const MAX_TEXT = 2000;
const MAX_IMAGE_B64 = Math.ceil((4 * 1024 * 1024 * 4) / 3);

/**
 * Test Arena (brief §4.3): runs the exact customer-reply pipeline in sandbox mode. Nothing is sent to Meta and no
 * conversation is created or changed; usage is logged with sandbox = true.
 * POST { accountId, messages: [{ from: "customer" | "ai", text }], image?: { mime, data } }
 */
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Invalid request");
  const account = await prisma.socialAccount.findFirst({ where: { id: String(b.accountId ?? ""), organizationId: access.organizationId, platform: { in: ["FACEBOOK", "WHATSAPP"] } }, select: { id: true, platform: true } });
  if (!account) return fail("Choose a page or number", 404);
  const list = Array.isArray(b.messages) ? b.messages.slice(-MAX_MESSAGES) : [];
  const messages = list
    .map((m: Record<string, unknown>) => ({ from: m?.from === "ai" ? "ai" : "customer", text: typeof m?.text === "string" ? m.text.slice(0, MAX_TEXT) : "" }))
    .filter((m: { text: string }) => m.text.trim());
  let image: InlineImage | null = null;
  if (b.image && typeof b.image === "object") {
    const mime = String(b.image.mime ?? "");
    const data = String(b.image.data ?? "");
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime) || !/^[A-Za-z0-9+/=]+$/.test(data) || data.length > MAX_IMAGE_B64) return fail("Photos must be JPEG, PNG, WebP or GIF up to 4 MB");
    image = { mime, data };
  }
  // Trailing customer messages are the unanswered turn; everything before is history.
  let split = messages.length;
  while (split > 0 && messages[split - 1].from === "customer") split--;
  const pending = messages.slice(split);
  const voice = b.voice === true; // a recorded voice note: the AI gets the same "cannot open audio" note as live
  if (!pending.length && !image && !voice) return fail("Write a customer message first");
  const now = new Date();
  const cfg = await loadAiConfig(access.organizationId, account.id);
  try {
    const result = await runAiPipeline({
      scope: { organizationId: access.organizationId, socialAccountId: account.id, conversationId: null, sandbox: true },
      channel: account.platform,
      customerName: null,
      cfg,
      history: messages.slice(0, split).map((m: { from: string; text: string }) => ({ direction: m.from === "ai" ? "OUT" : "IN", body: m.text, type: "text" })) as never,
      pending: [
        ...pending.map((m: { text: string }) => ({ body: m.text, type: "text", attachments: null })),
        ...(voice ? [{ body: "", type: "audio", attachments: [{ kind: "audio" }] }] : []),
        ...(!pending.length && !voice ? [{ body: "", type: "image", attachments: null }] : []),
      ] as never,
      inlineImages: image ? [image] : [],
    });
    // First successful test marks the onboarding step "Test in the arena" as done.
    const tested = await prisma.activityLog.findFirst({ where: { organizationId: access.organizationId, action: "SUPPORT_ARENA_TESTED" }, select: { id: true } });
    if (!tested) await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_ARENA_TESTED", entityType: "SocialAccount", entityId: account.id, details: {} } }).catch(() => null);
    if (result.kind === "pause") return NextResponse.json({ kind: "pause", note: result.note, at: now.toISOString() });
    return NextResponse.json({ kind: "reply", text: result.text, images: result.images, videos: result.videos, handoff: result.handoff, provider: result.provider, model: result.model, guardrail: result.guardrail, at: now.toISOString() });
  } catch (e) {
    const message = e instanceof AiProviderError || e instanceof Error ? e.message : "The AI did not answer";
    return fail(message.slice(0, 300), 502);
  }
}
