import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import { ownedByOtherCompany } from "@/lib/account-owner";
import { encryptToken } from "@/lib/meta-connection";
import { getPhoneNumber, subscribeAppToWaba } from "@/lib/whatsapp";

export const runtime = "nodejs";

// Admin-only: register a number by Phone Number ID + WABA ID + access token.
// Used for Meta's test number (App Review recording) and system-user setups that skip Embedded Signup.
export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await hasOrgPermission(userId, organizationId, "whatsapp.numbers.manage"))) {
    return NextResponse.json({ error: "Your role cannot connect WhatsApp numbers." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const phoneNumberId = String(body.phoneNumberId ?? "").trim();
  const wabaId = String(body.wabaId ?? "").trim();
  const accessToken = String(body.accessToken ?? "").trim();
  if (!/^\d+$/.test(phoneNumberId) || !/^\d+$/.test(wabaId) || !accessToken) {
    return NextResponse.json({ error: "Phone Number ID, WhatsApp Business Account ID and access token are required." }, { status: 400 });
  }

  try {
    // Validates the token against this number before anything is saved.
    const info = await getPhoneNumber(phoneNumberId, accessToken);
    // Checked after Meta confirmed the token, so nobody can probe which numbers others use.
    if (await ownedByOtherCompany(organizationId, "WHATSAPP", phoneNumberId)) {
      return NextResponse.json({ error: "This number is already connected to another company in this hub. Remove it there first." }, { status: 409 });
    }
    await subscribeAppToWaba(wabaId, accessToken);

    const data = {
      name: info.verified_name ?? info.display_phone_number ?? phoneNumberId,
      username: info.display_phone_number ?? null,
      status: "CONNECTED" as const,
      accessTokenCiphertext: encryptToken(accessToken),
      metadata: {
        wabaId,
        displayPhoneNumber: info.display_phone_number ?? null,
        isOnBizApp: Boolean(info.is_on_biz_app),
        platformType: info.platform_type ?? null,
        qualityRating: info.quality_rating ?? null,
        syncErrors: [] as string[],
        connectedVia: "manual",
        connectedAt: new Date().toISOString(),
      },
    };

    await prisma.socialAccount.upsert({
      where: {
        organizationId_platform_externalAccountId: { organizationId, platform: "WHATSAPP", externalAccountId: phoneNumberId },
      },
      update: data,
      create: { organizationId, platform: "WHATSAPP", externalAccountId: phoneNumberId, ...data },
    });

    return NextResponse.json({ ok: true, name: data.name, phone: data.username });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not verify this number with Meta" }, { status: 502 });
  }
}
