import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";
import { getMediaInfo } from "@/lib/whatsapp";
import { isMetaCdnUrl } from "@/lib/support/channels/meta";
import { findVisibleConversation, getSupportAccess } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import type { SupportAttachment } from "@/lib/support/ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 25 * 1024 * 1024;

// Streams a message attachment from Meta on demand (spec D6: nothing is stored on our disk).
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/support/media/[messageId]/[index]">) {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  const { messageId, index } = await ctx.params;
  const message = await prisma.supportMessage.findFirst({ where: { id: messageId, organizationId: access.organizationId }, select: { conversationId: true, attachments: true, senderType: true } });
  if (!message) return fail("Not found", 404);
  const conv = await findVisibleConversation(access, message.conversationId);
  if (!conv) return fail("Not found", 404);
  const list = (Array.isArray(message.attachments) ? message.attachments : []) as SupportAttachment[];
  const att = list[Number(index)];
  if (!att) return fail("Not found", 404);

  const account = await prisma.socialAccount.findFirst({ where: { id: conv.socialAccountId, organizationId: access.organizationId }, select: { accessTokenCiphertext: true } });
  try {
    let upstream: Response;
    if (att.mediaId && account?.accessTokenCiphertext) {
      const token = decryptToken(account.accessTokenCiphertext);
      const info = await getMediaInfo(att.mediaId, token);
      if (!isMetaCdnUrl(info.url)) return fail("Unexpected media host", 502);
      upstream = await fetch(info.url, { headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(30000) });
    } else if (att.url && isMetaCdnUrl(att.url)) {
      upstream = await fetch(att.url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
    } else if (att.url && message.senderType === "AI" && att.url.startsWith("https://")) {
      // Catalog photo the AI sent by link (owner-entered https URL): show it directly, nothing is proxied.
      return NextResponse.redirect(att.url, 302);
    } else {
      return fail("Media is no longer available from Meta", 410);
    }
    if (!upstream.ok || !upstream.body) return fail("Media is no longer available from Meta", 410);
    const size = Number(upstream.headers.get("content-length") || 0);
    if (size > MAX_BYTES) return fail("Media is too large to preview", 413);
    const contentType = upstream.headers.get("content-type") || att.mime || "application/octet-stream";
    const safeName = (att.name || "attachment").replace(/[^\w.\- ]/g, "_");
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=600",
        "Content-Disposition": (contentType.startsWith("image/") || contentType.startsWith("audio/") || contentType.startsWith("video/") ? "inline" : "attachment") + '; filename="' + safeName + '"',
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return fail("Media is no longer available from Meta", 410);
  }
}
