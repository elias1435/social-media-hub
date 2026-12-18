import "server-only";
import { prisma } from "@/lib/prisma";

/** "org" (or empty) = organization-wide; otherwise a page/number id of the same organization. */
export async function resolveScope(organizationId: string, raw: string | null | undefined): Promise<{ socialAccountId: string | null } | null> {
  if (!raw || raw === "org") return { socialAccountId: null };
  const acc = await prisma.socialAccount.findFirst({ where: { id: raw, organizationId, platform: { in: ["FACEBOOK", "WHATSAPP"] } }, select: { id: true } });
  return acc ? { socialAccountId: acc.id } : null;
}

const int = (v: unknown, min: number, max: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : undefined);
export const clampInt = int;

export function moneyOrNull(v: unknown): number | null | false {
  if (v == null || v === "") return null;
  const n = Number(typeof v === "string" ? v.replace(/,/g, "") : v);
  return Number.isFinite(n) && n >= 0 && n < 100_000_000 ? Math.round(n * 100) / 100 : false;
}

export function textOrNull(v: unknown, max: number): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}
