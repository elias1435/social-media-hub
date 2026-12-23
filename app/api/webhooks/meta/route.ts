import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyMetaSignature } from "@/lib/whatsapp";
import { handleMessagingEntry, ingestWhatsApp, updateWhatsAppStatus } from "@/lib/support/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Meta webhook verification handshake.
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (expected && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === expected) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new NextResponse("Bad JSON", { status: 400 });
  }

  try {
    if (payload.object === "whatsapp_business_account") {
      for (const entry of payload.entry ?? []) {
        for (const change of entry.changes ?? []) {
          await handleWaChange(change.field, change.value);
        }
      }
    } else if (payload.object === "page" || payload.object === "instagram") {
      // Messenger and Instagram DMs for the Support inbox.
      for (const entry of payload.entry ?? []) {
        await handleMessagingEntry(payload.object, entry);
      }
    }
  } catch (e) {
    console.error("[webhook] processing error", e);
  }

  // Always acknowledge a correctly signed event so Meta does not retry endlessly.
  return NextResponse.json({ ok: true });
}

const ts = (s?: string | number) => new Date(Number(s ?? Math.floor(Date.now() / 1000)) * 1000);

const textOf = (m: any): string | null =>
  m?.text?.body ??
  m?.button?.text ??
  m?.interactive?.button_reply?.title ??
  m?.interactive?.list_reply?.title ??
  m?.image?.caption ??
  m?.video?.caption ??
  m?.document?.filename ??
  null;

async function findAccount(phoneNumberId?: string) {
  if (!phoneNumberId) return null;
  return prisma.socialAccount.findFirst({
    // A number removed from the hub is DISCONNECTED: ignore its messages.
    where: { platform: "WHATSAPP", externalAccountId: String(phoneNumberId), status: { not: "DISCONNECTED" } },
    select: { id: true, organizationId: true },
  });
}

async function saveMessage(
  acc: { id: string; organizationId: string },
  m: any,
  direction: "INBOUND" | "OUTBOUND" | "ECHO",
  contactWaId?: string,
  contactName?: string | null,
  markRead = false,
) {
  if (!m?.id || !contactWaId) return;
  await prisma.whatsAppMessage.upsert({
    where: { waMessageId: m.id },
    update: {},
    create: {
      organizationId: acc.organizationId,
      socialAccountId: acc.id,
      waMessageId: m.id,
      contactWaId: String(contactWaId),
      contactName: contactName ?? null,
      direction,
      type: m.type ?? "unknown",
      body: textOf(m),
      timestamp: ts(m.timestamp),
      // Only live inbound messages count as unread; echoes and synced history are already read.
      readAt: direction === "INBOUND" && !markRead ? null : new Date(),
    },
  });
  // Support Suite dual-write (spec D1). Never let it break the legacy WhatsApp inbox.
  await ingestWhatsApp(acc, m, direction, String(contactWaId), contactName, textOf(m), markRead).catch((e) =>
    console.error("[webhook] support ingest failed", e instanceof Error ? e.message : e),
  );
}

async function handleWaChange(field: string, value: any) {
  const acc = await findAccount(value?.metadata?.phone_number_id);
  // Unknown or removed number: drop chat events here so customer text never reaches the log line below.
  if (!acc && ["messages", "smb_message_echoes", "history"].includes(field)) return;

  if (field === "messages" && acc) {
    const names = new Map<string, string>(
      (value.contacts ?? []).map((c: any) => [c.wa_id, c.profile?.name] as [string, string]),
    );
    for (const m of value.messages ?? []) {
      await saveMessage(acc, m, "INBOUND", m.from, names.get(m.from));
    }
    for (const s of value.statuses ?? []) {
      await prisma.whatsAppMessage.updateMany({ where: { waMessageId: s.id }, data: { status: s.status } });
      if (s.id && s.status) await updateWhatsAppStatus(String(s.id), String(s.status)).catch(() => null);
    }
    return;
  }

  // Messages staff send from the WhatsApp Business phone app (coexistence).
  if (field === "smb_message_echoes" && acc) {
    for (const m of value.message_echoes ?? []) {
      await saveMessage(acc, m, "ECHO", m.to);
    }
    return;
  }

  // Chat history shared during coexistence onboarding.
  if (field === "history" && acc) {
    for (const h of value.history ?? []) {
      for (const thread of h.threads ?? []) {
        for (const m of thread.messages ?? []) {
          const inbound = m.from === thread.id;
          await saveMessage(acc, m, inbound ? "INBOUND" : "ECHO", thread.id, null, true);
        }
      }
    }
    return;
  }

  // account_update, smb_app_state_sync (contacts) and anything else: log only for now.
  console.info("[webhook] " + field, JSON.stringify(value ?? {}).slice(0, 2000));
}
