import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_ROLES } from "@/lib/default-roles";
import { MODULE_KEYS, MODULES, requirementsOf, type ModuleKey } from "@/lib/modules/registry";

export const COMPANY_NAME_MAX = 120;

export function readCompanyName(v: unknown): string | null {
  const name = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return name.length >= 2 && name.length <= COMPANY_NAME_MAX ? name : null;
}

export async function companyNameTaken(name: string, exceptId?: string): Promise<boolean> {
  return (await prisma.organization.count({ where: { name, ...(exceptId ? { id: { not: exceptId } } : {}) } })) > 0;
}

/** Creates a company with the standard roles and only the chosen modules (plus the modules those need). */
export async function createCompany(input: { name: string; modules: ModuleKey[]; actorUserId: string }) {
  const on = new Set(input.modules.flatMap((k) => [k, ...requirementsOf(k)]).filter((k) => MODULES[k].available));
  // A random ending keeps addresses unique, also for names without Latin letters.
  const base = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "company";
  const slug = `${base}-${randomBytes(3).toString("hex")}`;
  const permissionIds = new Map((await prisma.permission.findMany({ select: { id: true, key: true } })).map((p) => [p.key, p.id]));

  return prisma.$transaction(
    async (tx) => {
      const company = await tx.organization.create({
        data: {
          name: input.name,
          slug,
          settings: { create: {} },
          // Every module gets a row: without one a module that is on by default would be given away.
          modules: { create: MODULE_KEYS.filter((k) => MODULES[k].available).map((moduleKey) => ({ moduleKey, enabled: on.has(moduleKey), updatedById: input.actorUserId })) },
        },
        select: { id: true, name: true },
      });
      for (const role of DEFAULT_ROLES) {
        await tx.role.create({
          data: {
            organizationId: company.id,
            key: role.key,
            name: role.name,
            description: role.description,
            permissions: { create: role.permissions.flatMap((key) => (permissionIds.has(key) ? [{ permissionId: permissionIds.get(key)! }] : [])) },
          },
        });
      }
      await tx.activityLog.create({
        data: { organizationId: company.id, actorUserId: input.actorUserId, action: "COMPANY_CREATED", entityType: "Organization", entityId: company.id, details: { modules: [...on] } satisfies Prisma.InputJsonObject },
      });
      return company;
    },
    { timeout: 20_000 },
  );
}
