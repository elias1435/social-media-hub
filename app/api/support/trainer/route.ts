import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { resolveScope } from "@/lib/support/ai-scope";
import { knowledgeChecklist } from "@/lib/support/knowledge";
import { runTrainer, type TrainerFile } from "@/lib/support/trainer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_FILE_B64 = Math.ceil((8 * 1024 * 1024 * 4) / 3);

async function scopeOf(organizationId: string, raw: string | null | undefined) {
  const s = await resolveScope(organizationId, raw);
  return s ? { organizationId, socialAccountId: s.socialAccountId } : null;
}

// GET ?scope=org|<accountId> → trainer chat history + "what the AI knows" checklist
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const scope = await scopeOf(access.organizationId, req.nextUrl.searchParams.get("scope"));
  if (!scope) return fail("Unknown page or number", 404);
  const [messages, checklist] = await Promise.all([
    prisma.trainerMessage.findMany({ where: scope, orderBy: { createdAt: "asc" }, take: 200, select: { id: true, role: true, body: true, createdAt: true } }),
    knowledgeChecklist(scope),
  ]);
  return NextResponse.json({ messages, checklist });
}

function parseFile(f: unknown): TrainerFile | null | false {
  if (!f || typeof f !== "object") return null;
  const o = f as Record<string, unknown>;
  const name = String(o.name ?? "file").slice(0, 120);
  const mime = String(o.mime ?? "");
  if (typeof o.text === "string") return { kind: "text", text: o.text.slice(0, 20000), name };
  const data = String(o.data ?? "");
  if (!data || data.length > MAX_FILE_B64 || !/^[A-Za-z0-9+/=]+$/.test(data)) return false;
  if (mime === "application/pdf") return { kind: "pdf", data, name };
  if (/^image\/(jpeg|png|webp|gif)$/.test(mime)) return { kind: "image", mime, data, name };
  return false;
}

// POST { scope, text, file?: { name, mime, data } | { name, text } }
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return fail("Invalid request");
  const scope = await scopeOf(access.organizationId, b.scope);
  if (!scope) return fail("Unknown page or number", 404);
  const text = typeof b.text === "string" ? b.text.slice(0, 4000) : "";
  const file = parseFile(b.file);
  if (file === false) return fail("Attach a PDF, an image (JPEG/PNG/WebP) or a text/CSV file up to 8 MB");
  if (!text.trim() && !file) return fail("Write a message");
  try {
    const result = await runTrainer(scope, text, file);
    if (result.changes.length) {
      await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_TRAINER_UPDATED", entityType: "BusinessProfile", entityId: scope.socialAccountId ?? access.organizationId, details: { scope: scope.socialAccountId ?? "org", changes: result.changes } } }).catch(() => null);
    }
    return NextResponse.json({ ...result, checklist: await knowledgeChecklist(scope) });
  } catch (e) {
    return fail((e instanceof Error ? e.message : "The assistant did not answer").slice(0, 300), 502);
  }
}

// DELETE ?scope= → "Start over": clears the trainer chat only (saved business facts stay).
export async function DELETE(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const scope = await scopeOf(access.organizationId, req.nextUrl.searchParams.get("scope"));
  if (!scope) return fail("Unknown page or number", 404);
  await prisma.trainerMessage.deleteMany({ where: scope });
  return NextResponse.json({ ok: true });
}
