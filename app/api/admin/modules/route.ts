import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSystemAdmin } from "@/lib/ai/admin";
import { changesFor, isModuleKey, MODULES, resolveModules } from "@/lib/modules/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

// PATCH { organizationId, module, enabled }: system admins switch one module of one company.
// Modules it needs are switched on with it; modules that need it are switched off with it.
export async function PATCH(req: NextRequest) {
  const admin = await requireSystemAdmin();
  if (!admin) return fail("Only system administrators can change modules.", 403);
  const body = await req.json().catch(() => null);
  const organizationId = typeof body?.organizationId === "string" ? body.organizationId : "";
  const moduleKey = body?.module;
  const enabled = body?.enabled;
  if (!organizationId || !isModuleKey(moduleKey) || typeof enabled !== "boolean") return fail("Invalid module change");
  if (enabled && !MODULES[moduleKey].available) return fail(MODULES[moduleKey].name + " is not ready yet.", 409);

  const result = await prisma.$transaction(async (tx) => {
    // Lock the company row, so two changes at the same time cannot leave a module on without what it needs.
    const found = await tx.$queryRaw<{ id: string }[]>`SELECT \`id\` FROM \`Organization\` WHERE \`id\` = ${organizationId} FOR UPDATE`;
    if (!found.length) return null;
    const load = async () => resolveModules(Object.fromEntries((await tx.organizationModule.findMany({ where: { organizationId } })).map((r) => [r.moduleKey, r.enabled])));
    const changed = changesFor(await load(), moduleKey, enabled);
    for (const key of changed) {
      await tx.organizationModule.upsert({
        where: { organizationId_moduleKey: { organizationId, moduleKey: key } },
        create: { organizationId, moduleKey: key, enabled, updatedById: admin.userId },
        update: { enabled, updatedById: admin.userId },
      });
    }
    if (changed.length) {
      await tx.activityLog.create({ data: { organizationId, actorUserId: admin.userId, action: enabled ? "MODULES_SWITCHED_ON" : "MODULES_SWITCHED_OFF", entityType: "Organization", entityId: organizationId, details: { requested: moduleKey, changed } } });
    }
    return { active: await load(), changed };
  });
  if (!result) return fail("Company not found", 404);
  return NextResponse.json(result);
}
