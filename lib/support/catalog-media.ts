import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { uploadedMediaId, type CatalogMediaKind } from "@/lib/support/catalog-media-path";

/** Browser uploads arrive in pieces of this size, well under MySQL packet and hosting proxy limits. */
export const CHUNK_BYTES = 1024 * 1024;
/** WhatsApp's own limits: photos 5 MB, videos 16 MB. */
export const MAX_MEDIA_BYTES: Record<CatalogMediaKind, number> = { image: 5 * 1024 * 1024, video: 16 * 1024 * 1024 };
const ORPHAN_MS = 24 * 60 * 60 * 1000;

/** Total space for uploads. Hostinger stops all database writes when a database is over its plan limit, so stay well below it. */
function storageLimitMb(): number {
  const n = Number(process.env.CATALOG_MEDIA_MAX_MB);
  return Number.isFinite(n) && n > 0 ? n : 500;
}

const idsIn = (...lists: unknown[]) => lists.flatMap((l) => (Array.isArray(l) ? l : [])).map(uploadedMediaId).filter((x): x is string => x !== null);

/** True when an item points at an upload that is missing, unfinished or belongs to another organization. */
export async function missingCatalogMedia(organizationId: string, items: { images?: unknown; videos?: unknown }[]): Promise<boolean> {
  const ids = [...new Set(items.flatMap((i) => idsIn(i.images, i.videos)))];
  if (!ids.length) return false;
  return (await prisma.catalogMedia.count({ where: { organizationId, id: { in: ids }, completedAt: { not: null } } })) !== ids.length;
}

/** Deletes uploads older than a day that no catalog item uses (cancelled forms, replaced photos, deleted items). */
async function removeUnusedMedia(organizationId: string) {
  const old = await prisma.catalogMedia.findMany({ where: { organizationId, createdAt: { lt: new Date(Date.now() - ORPHAN_MS) } }, select: { id: true } });
  if (!old.length) return;
  const items = await prisma.catalogItem.findMany({ where: { organizationId }, select: { images: true, videos: true } });
  const used = new Set(items.flatMap((i) => idsIn(i.images, i.videos)));
  const unused = old.map((m) => m.id).filter((id) => !used.has(id));
  if (unused.length) await prisma.catalogMedia.deleteMany({ where: { organizationId, id: { in: unused } } });
}

export async function startUpload(organizationId: string, userId: string, kind: CatalogMediaKind, size: number, name: string | null): Promise<{ id: string } | { error: string }> {
  await removeUnusedMedia(organizationId);
  // The limit is for the whole database, so it counts every organization.
  const used = (await prisma.catalogMedia.aggregate({ _sum: { size: true } }))._sum.size ?? 0;
  const limit = storageLimitMb();
  if (used + size > limit * 1024 * 1024) return { error: `Catalog upload space is full (${limit} MB). Remove some videos first.` };
  const id = randomBytes(16).toString("hex");
  await prisma.catalogMedia.create({ data: { id, organizationId, kind, mime: kind === "video" ? "video/mp4" : "image/jpeg", name, size, createdByUserId: userId } });
  return { id };
}

/** Checks a finished upload by its content, not its name. Returns an error for the user, or null. */
export function checkMediaContent(kind: CatalogMediaKind, buf: Buffer): string | null {
  if (kind === "image") return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? null : "This file is not a photo.";
  const notMp4 = "This is not an MP4 video. WhatsApp only accepts MP4, so convert it first.";
  if (buf.toString("latin1", 4, 8) !== "ftyp" || buf.toString("latin1", 8, 12) === "qt  ") return notMp4;
  // Walk the top-level boxes to "moov", which names the video format.
  for (let at = 0; at + 8 <= buf.length; ) {
    let size = buf.readUInt32BE(at);
    if (size === 1 && at + 16 <= buf.length) size = Number(buf.readBigUInt64BE(at + 8));
    else if (size === 0) size = buf.length - at;
    if (size < 8) break;
    if (buf.toString("latin1", at + 4, at + 8) === "moov") {
      const moov = buf.subarray(at, at + size);
      return moov.includes("avc1") || moov.includes("avc3") ? null : "This video is not in H.264 format, so WhatsApp cannot play it. Save it as MP4 (H.264) and upload it again.";
    }
    at += size;
  }
  return notMp4;
}
