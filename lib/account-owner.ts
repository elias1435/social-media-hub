import "server-only";
import type { SocialPlatform } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * True when another company already has this Page or number connected. One Page or number belongs to one company:
 * otherwise both would store the same customer chats, and both could answer them.
 */
export async function ownedByOtherCompany(organizationId: string, platform: SocialPlatform, externalAccountId: string): Promise<boolean> {
  return (await prisma.socialAccount.count({ where: { platform, externalAccountId, status: { not: "DISCONNECTED" }, organizationId: { not: organizationId } } })) > 0;
}
