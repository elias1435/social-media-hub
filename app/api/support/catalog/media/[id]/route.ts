import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { checkMediaContent, CHUNK_BYTES } from "@/lib/support/catalog-media";
import { mediaPath, type CatalogMediaKind } from "@/lib/support/catalog-media-path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = RouteContext<"/api/support/catalog/media/[id]">;

const openUpload = (id: string, organizationId: string) => prisma.catalogMedia.findFirst({ where: { id, organizationId, completedAt: null } });

// PUT ?index=n with the raw bytes of one piece. Sending the same piece twice is safe.
export async function PUT(req: NextRequest, ctx: Ctx) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const media = await openUpload((await ctx.params).id, access.organizationId);
  if (!media) return fail("Upload not found", 404);
  const idx = Number(req.nextUrl.searchParams.get("index") ?? NaN);
  if (!Number.isInteger(idx) || idx < 0 || idx * CHUNK_BYTES >= media.size) return fail("Invalid piece");
  const expected = Math.min(CHUNK_BYTES, media.size - idx * CHUNK_BYTES);
  if (Number(req.headers.get("content-length") ?? expected) !== expected) return fail("Invalid piece size");
  const data = new Uint8Array(await req.arrayBuffer());
  if (data.length !== expected) return fail("Invalid piece size");
  await prisma.catalogMediaChunk.upsert({ where: { mediaId_idx: { mediaId: media.id, idx } }, create: { mediaId: media.id, idx, data }, update: { data } });
  return NextResponse.json({ ok: true });
}

// POST finishes the upload: checks that every piece arrived and that the content is a usable photo or video.
export async function POST(_req: NextRequest, ctx: Ctx) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const media = await openUpload((await ctx.params).id, access.organizationId);
  if (!media) return fail("Upload not found", 404);
  const chunks = await prisma.catalogMediaChunk.findMany({ where: { mediaId: media.id }, orderBy: { idx: "asc" }, select: { data: true } });
  const buf = Buffer.concat(chunks.map((c) => c.data));
  if (buf.length !== media.size) return fail("The upload is incomplete. Try again.");
  const kind = media.kind as CatalogMediaKind;
  const problem = checkMediaContent(kind, buf);
  if (problem) {
    await prisma.catalogMedia.delete({ where: { id: media.id } });
    return fail(problem, 415);
  }
  await prisma.catalogMedia.update({ where: { id: media.id }, data: { completedAt: new Date() } });
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_CATALOG_MEDIA_UPLOADED", entityType: "CatalogMedia", entityId: media.id, details: { kind, name: media.name, size: media.size } } }).catch(() => null);
  return NextResponse.json({ path: mediaPath(media.id, kind) });
}
