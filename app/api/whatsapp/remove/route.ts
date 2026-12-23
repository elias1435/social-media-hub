import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";

export const runtime = "nodejs";

// Removes a number from the hub: its token is deleted and the webhook stops saving its messages.
// The row stays (as DISCONNECTED) because deleting it would cascade to every chat, order and AI setting under it.
// Adding the same number again reconnects it with its history.
export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await hasOrgPermission(userId, organizationId, "whatsapp.numbers.manage"))) {
    return NextResponse.json({ error: "Your role cannot remove WhatsApp numbers." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || !body.id) return NextResponse.json({ error: "Missing number" }, { status: 400 });

  const result = await prisma.socialAccount.updateMany({
    where: { id: body.id, organizationId, platform: "WHATSAPP", status: { not: "DISCONNECTED" } },
    data: { status: "DISCONNECTED", accessTokenCiphertext: null, refreshTokenCiphertext: null, tokenExpiresAt: null },
  });
  if (!result.count) return NextResponse.json({ error: "Number not found" }, { status: 404 });

  await prisma.activityLog
    .create({ data: { organizationId, actorUserId: userId, action: "WHATSAPP_NUMBER_REMOVED", entityType: "SocialAccount", entityId: body.id } })
    .catch(() => null);
  return NextResponse.json({ ok: true });
}
