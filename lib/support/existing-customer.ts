import "server-only";
import type { SupportConversation } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptToken } from "@/lib/meta-connection";
import { oldestMessageWithUser } from "@/lib/support/channels/meta";

/**
 * Second check behind "Only answer new customers" (Tuvia, 2026-12-23): a chat whose first message in the hub is
 * after the AI was turned on may still be an old customer whose history was never imported. Looks for older
 * messages in the old WhatsApp inbox table, and for Messenger/Instagram asks Meta directly.
 * Returns UNKNOWN when it can't tell (e.g. Meta refused); the caller then keeps the AI quiet without switching
 * the chat off, and checks again on the next message.
 */
export async function wroteBefore(conv: SupportConversation, since: Date): Promise<"EXISTING" | "NEW" | "UNKNOWN"> {
  if (conv.channel === "WHATSAPP") {
    const old = await prisma.whatsAppMessage.findFirst({
      where: { organizationId: conv.organizationId, contactWaId: conv.externalThreadId, timestamp: { lt: since } },
      select: { id: true },
    });
    return old ? "EXISTING" : "NEW";
  }
  if (conv.channel !== "FACEBOOK" && conv.channel !== "INSTAGRAM") return "UNKNOWN";
  const account = await prisma.socialAccount.findFirst({
    where: { id: conv.socialAccountId, organizationId: conv.organizationId },
    select: { externalAccountId: true, accessTokenCiphertext: true },
  });
  if (!account?.accessTokenCiphertext) return "UNKNOWN";
  try {
    const token = decryptToken(account.accessTokenCiphertext);
    const oldest = await oldestMessageWithUser(account.externalAccountId, token, conv.channel === "INSTAGRAM" ? "instagram" : "messenger", conv.externalThreadId);
    return oldest && oldest < since ? "EXISTING" : "NEW";
  } catch (e) {
    console.error("[support-ai] existing-customer check failed", conv.id, e instanceof Error ? e.message : e);
    return "UNKNOWN";
  }
}
