import { prisma } from "@/lib/prisma";
import { CHUNK_BYTES } from "@/lib/support/catalog-media";
import { uploadedMediaId } from "@/lib/support/catalog-media-path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public on purpose: WhatsApp and Messenger download product photos and videos from here. Ids are random and only
// finished catalog uploads are served. Supports byte ranges, which Safari needs to play video.
export async function GET(req: Request, ctx: RouteContext<"/catalog-media/[file]">) {
  const { file } = await ctx.params;
  const id = uploadedMediaId("/catalog-media/" + file);
  const media = id ? await prisma.catalogMedia.findFirst({ where: { id, kind: file.endsWith(".mp4") ? "video" : "image", completedAt: { not: null } } }) : null;
  if (!media) return new Response("Not found", { status: 404 });

  const headers = new Headers({
    "Content-Type": media.mime,
    "Cache-Control": "public, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  let start = 0;
  let end = media.size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else start = Math.max(0, media.size - Number(range[2]));
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${media.size}` } });
    status = 206;
    headers.set("Content-Range", `bytes ${start}-${end}/${media.size}`);
  }
  headers.set("Content-Length", String(end - start + 1));
  if (req.method === "HEAD") return new Response(null, { status, headers });

  let idx = Math.floor(start / CHUNK_BYTES);
  const last = Math.floor(end / CHUNK_BYTES);
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const chunk = await prisma.catalogMediaChunk.findUnique({ where: { mediaId_idx: { mediaId: media.id, idx } }, select: { data: true } });
        if (!chunk) return controller.error(new Error("Missing piece"));
        const base = idx * CHUNK_BYTES;
        controller.enqueue(chunk.data.subarray(Math.max(0, start - base), end - base + 1));
        if (idx++ >= last) controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  return new Response(body, { status, headers });
}
