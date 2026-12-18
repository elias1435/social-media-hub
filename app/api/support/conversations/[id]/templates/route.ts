import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";
import { listTemplates } from "@/lib/whatsapp";
import { findVisibleConversation, getSupportAccess } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Approved WhatsApp templates for the number this conversation runs on (used when the 24h window is closed).
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/support/conversations/[id]/templates">) {
  const access = await getSupportAccess();
  if (!access?.canReply) return forbidden();
  const { id } = await ctx.params;
  const conv = await findVisibleConversation(access, id);
  if (!conv) return fail("Conversation not found", 404);
  if (conv.channel !== "WHATSAPP") return NextResponse.json({ templates: [] });
  const account = await prisma.socialAccount.findFirst({ where: { id: conv.socialAccountId, organizationId: access.organizationId, status: "CONNECTED" } });
  const wabaId = (account?.metadata as { wabaId?: string } | null)?.wabaId;
  if (!account?.accessTokenCiphertext || !wabaId) return fail("WhatsApp number not connected", 404);
  try {
    const result = await listTemplates(wabaId, decryptToken(account.accessTokenCiphertext));
    const templates = (result.data ?? [])
      .filter((t) => t.status === "APPROVED")
      .map((t) => {
        const text = t.components?.find((c) => c.type === "BODY")?.text ?? "";
        return { name: t.name, language: t.language, category: t.category, body: text, params: (text.match(/\{\{\d+\}\}/g) ?? []).length };
      });
    return NextResponse.json({ templates });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Could not load templates", 502);
  }
}
