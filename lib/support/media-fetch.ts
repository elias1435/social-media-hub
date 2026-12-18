import "server-only";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";
import { getMediaInfo } from "@/lib/whatsapp";
import { isMetaCdnUrl } from "@/lib/support/channels/meta";
import type { SupportAttachment } from "@/lib/support/ingest";

const MAX_BYTES = 5 * 1024 * 1024;

/** Downloads one customer attachment into memory for the vision model (never written to disk, spec D6). */
export async function fetchAttachmentBytes(socialAccountId: string, att: SupportAttachment): Promise<{ mime: string; data: string } | null> {
  try {
    let res: Response;
    if (att.mediaId) {
      const account = await prisma.socialAccount.findUnique({ where: { id: socialAccountId }, select: { accessTokenCiphertext: true } });
      if (!account?.accessTokenCiphertext) return null;
      const token = decryptToken(account.accessTokenCiphertext);
      const info = await getMediaInfo(att.mediaId, token);
      if (!isMetaCdnUrl(info.url)) return null;
      res = await fetch(info.url, { headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(20000) });
    } else if (att.url && isMetaCdnUrl(att.url)) {
      res = await fetch(att.url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    } else {
      return null;
    }
    if (!res.ok) return null;
    const mime = (res.headers.get("content-type") || att.mime || "").split(";")[0].trim();
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return null;
    return { mime, data: buf.toString("base64") };
  } catch {
    return null;
  }
}
