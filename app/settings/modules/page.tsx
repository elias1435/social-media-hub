import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import ModulesClient from "@/components/settings/ModulesClient";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { resolveModules } from "@/lib/modules/registry";

export const dynamic = "force-dynamic";

export default async function ModulesPage() {
  const session = await auth();
  if (!session?.user?.isSystemAdmin) {
    return (
      <AppShell>
        <PageHeader title="Modules" description="Access permissions" />
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">Only system administrators can switch modules on or off.</div>
      </AppShell>
    );
  }
  const companies = await prisma.organization.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, modules: { select: { moduleKey: true, enabled: true } } } });
  return (
    <AppShell>
      <PageHeader title="Modules" description="Choose what each company can use. Switching a module off hides and blocks it for everyone in that company. Nothing is deleted." />
      <ModulesClient
        companies={companies.map((c) => ({ id: c.id, name: c.name, active: resolveModules(Object.fromEntries(c.modules.map((m) => [m.moduleKey, m.enabled]))) }))}
        ownId={session.user.organizationId}
      />
    </AppShell>
  );
}
