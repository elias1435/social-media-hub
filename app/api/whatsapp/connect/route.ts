import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import { ownedByOtherCompany } from "@/lib/account-owner";
import { encryptToken } from "@/lib/meta-connection";
import {
  exchangeCodeForToken,
  subscribeAppToWaba,
  listWabaPhoneNumbers,
  getPhoneNumber,
  requestSmbSync,
} from "@/lib/whatsapp";

export const runtime = "nodejs";

// Called by ConnectWhatsAppButton after Meta Embedded Signup finishes.
export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await hasOrgPermission(userId, organizationId, "whatsapp.numbers.manage"))) {
    return NextResponse.json({ error: "Your role cannot connect WhatsApp numbers." }, { status: 403 });
  }

  const { code, wabaId, phoneNumberId } = await req.json();
  if (!code || !wabaId) {
    return NextResponse.json({ error: "code and wabaId are required" }, { status: 400 });
  }

  try {
    const token = await exchangeCodeForToken(String(code));
    await subscribeAppToWaba(String(wabaId), token);

    const ids: string[] = phoneNumberId
      ? [String(phoneNumberId)]
      : (await listWabaPhoneNumbers(String(wabaId), token)).data.map((p) => p.id);

    let connected = 0;
    for (const id of ids) {
      if (await ownedByOtherCompany(organizationId, "WHATSAPP", id)) {
        if (phoneNumberId) return NextResponse.json({ error: "This number is already connected to another company in this hub. Remove it there first." }, { status: 409 });
        continue;
      }
      const info = await getPhoneNumber(id, token);
      const syncErrors: string[] = [];

      if (info.is_on_biz_app) {
        // Coexistence: contacts and history must be requested within 24h of onboarding, once each.
        for (const t of ["smb_app_state_sync", "history"] as const) {
          try {
            await requestSmbSync(id, token, t);
          } catch (e) {
            syncErrors.push(t + ": " + (e instanceof Error ? e.message : "failed"));
          }
        }
      }

      const data = {
        name: info.verified_name ?? info.display_phone_number ?? id,
        username: info.display_phone_number ?? null,
        status: "CONNECTED" as const,
        accessTokenCiphertext: encryptToken(token),
        metadata: {
          wabaId: String(wabaId),
          displayPhoneNumber: info.display_phone_number ?? null,
          isOnBizApp: Boolean(info.is_on_biz_app),
          platformType: info.platform_type ?? null,
          qualityRating: info.quality_rating ?? null,
          syncErrors,
          connectedAt: new Date().toISOString(),
        },
      };

      await prisma.socialAccount.upsert({
        where: {
          organizationId_platform_externalAccountId: {
            organizationId,
            platform: "WHATSAPP",
            externalAccountId: id,
          },
        },
        update: data,
        create: { organizationId, platform: "WHATSAPP", externalAccountId: id, ...data },
      });
      connected++;
    }

    return NextResponse.json({ ok: true, connected });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Connect failed" }, { status: 502 });
  }
}
