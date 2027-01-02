import "server-only";
import { prisma } from "@/lib/prisma";
import { activeModules, offChannels } from "@/lib/modules/server";

export type SupportAccountOption = { value: string; accountId: string; channel: "FACEBOOK" | "INSTAGRAM" | "WHATSAPP"; name: string; detail: string };

/** Pages, their linked Instagram accounts and WhatsApp numbers of one organization, for the inbox switcher. */
export async function supportAccountOptions(organizationId: string): Promise<SupportAccountOption[]> {
  const hidden = offChannels(await activeModules(organizationId));
  const rows = await prisma.socialAccount.findMany({
    where: { organizationId, status: "CONNECTED", platform: { in: ["FACEBOOK", "WHATSAPP"] } },
    select: { id: true, name: true, platform: true, username: true, metadata: true },
    orderBy: { name: "asc" },
  });
  const out: SupportAccountOption[] = [];
  for (const r of rows) {
    if (r.platform === "WHATSAPP") {
      out.push({ value: r.id + "|WHATSAPP", accountId: r.id, channel: "WHATSAPP", name: r.name, detail: r.username ?? "WhatsApp" });
      continue;
    }
    out.push({ value: r.id + "|FACEBOOK", accountId: r.id, channel: "FACEBOOK", name: r.name, detail: "Facebook Page" });
    const meta = (r.metadata ?? {}) as { instagramId?: string | null; instagramUsername?: string | null };
    if (meta.instagramId) out.push({ value: r.id + "|INSTAGRAM", accountId: r.id, channel: "INSTAGRAM", name: meta.instagramUsername ? "@" + meta.instagramUsername : r.name + " (Instagram)", detail: "Instagram · " + r.name });
  }
  return out.filter((o) => !hidden.includes(o.channel));
}
