import { NextRequest, NextResponse } from "next/server";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { textOrNull } from "@/lib/support/ai-scope";
import { CHUNK_BYTES, MAX_MEDIA_BYTES, startUpload } from "@/lib/support/catalog-media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST { kind: "image" | "video", size, name? } starts an upload. Then PUT the pieces and POST to /[id] to finish.
export async function POST(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "orders");
  if (!access) return forbidden();
  const b = await req.json().catch(() => null);
  const kind = b?.kind;
  if (kind !== "image" && kind !== "video") return fail("Choose a photo or a video");
  const size = Number(b.size);
  if (!Number.isInteger(size) || size < 1) return fail("The file is empty");
  if (size > MAX_MEDIA_BYTES[kind as "image" | "video"]) return fail(kind === "video" ? "Videos can be up to 16 MB (WhatsApp's limit)" : "Photos can be up to 5 MB (WhatsApp's limit)", 413);
  const started = await startUpload(access.organizationId, access.userId, kind, size, textOrNull(b.name, 190) || null);
  if ("error" in started) return fail(started.error, 413);
  return NextResponse.json({ id: started.id, chunkBytes: CHUNK_BYTES }, { status: 201 });
}
