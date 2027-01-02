import "server-only";
import { cache } from "react";
import type { SupportChannel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MODULE_KEYS, resolveModules, type ModuleKey } from "@/lib/modules/registry";

/** The modules that are on for a company. A suspended company has none, so nothing is sent or published for it. Read once per page render. */
export const activeModules = cache(async (organizationId: string): Promise<ModuleKey[]> => {
  const company = await prisma.organization.findUnique({ where: { id: organizationId }, select: { status: true, modules: { select: { moduleKey: true, enabled: true } } } });
  if (company?.status !== "ACTIVE") return [];
  return resolveModules(Object.fromEntries(company.modules.map((r) => [r.moduleKey, r.enabled])));
});

export async function hasModule(organizationId: string, key: ModuleKey): Promise<boolean> {
  return (await activeModules(organizationId)).includes(key);
}

export function offModules(active: ModuleKey[]): ModuleKey[] {
  return MODULE_KEYS.filter((k) => !active.includes(k));
}

const CHANNEL_MODULE: Partial<Record<SupportChannel, ModuleKey>> = { FACEBOOK: "facebook", INSTAGRAM: "instagram", WHATSAPP: "whatsapp" };

/** Inbox channels whose module is off. Their chats stay stored but are hidden and cannot be answered. */
export function offChannels(active: ModuleKey[]): SupportChannel[] {
  return (Object.keys(CHANNEL_MODULE) as SupportChannel[]).filter((c) => !active.includes(CHANNEL_MODULE[c]!));
}

/** Account platforms the Support pages may list. */
export async function supportPlatforms(organizationId: string): Promise<("FACEBOOK" | "WHATSAPP")[]> {
  const off = offChannels(await activeModules(organizationId));
  return (["FACEBOOK", "WHATSAPP"] as const).filter((p) => !off.includes(p));
}
