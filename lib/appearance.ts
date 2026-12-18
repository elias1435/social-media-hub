import "server-only";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { LOCALE_COOKIE, normalizeAppearance, SIDEBAR_COOKIE, type Appearance, type Locale } from "@/lib/appearance-presets";

export async function getAppearance(): Promise<Appearance> {
  const row = await prisma.appSetting.findUnique({ where: { key: "appearance" } }).catch(() => null);
  return normalizeAppearance(row?.value);
}

/** Per-user choices (cookies) layered over the admin defaults. */
export async function getUiPreferences(): Promise<Appearance & { sidebarCollapsed: boolean; locale: Locale }> {
  const [appearance, jar] = await Promise.all([getAppearance(), cookies()]);
  const sidebar = jar.get(SIDEBAR_COOKIE)?.value;
  const locale = jar.get(LOCALE_COOKIE)?.value;
  return {
    ...appearance,
    sidebarCollapsed: sidebar ? sidebar === "collapsed" : appearance.sidebarDefault === "collapsed",
    locale: locale === "bn" || locale === "en" ? locale : appearance.defaultLocale,
  };
}
