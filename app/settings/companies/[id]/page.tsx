import Link from "next/link";
import { notFound } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import CompanyControls from "@/components/companies/CompanyControls";
import CompanyInvitations from "@/components/companies/CompanyInvitations";
import ModulesClient from "@/components/settings/ModulesClient";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { resolveModules } from "@/lib/modules/registry";

export const dynamic = "force-dynamic";

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.isSystemAdmin) {
    return (
      <AppShell>
        <PageHeader title="Company" description="Access permissions" />
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">Only system administrators can manage companies.</div>
      </AppShell>
    );
  }
  const { id } = await params;
  const company = await prisma.organization.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      status: true,
      modules: { select: { moduleKey: true, enabled: true } },
      roles: { orderBy: { name: "asc" }, select: { id: true, name: true } },
      memberships: { orderBy: { createdAt: "asc" }, select: { id: true, role: { select: { name: true } }, user: { select: { name: true, email: true, status: true, isSystemAdmin: true } } } },
      invitations: { where: { acceptedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, email: true, roleId: true, expiresAt: true } },
    },
  });
  if (!company) notFound();
  const now = new Date();
  const roleName = new Map(company.roles.map((r) => [r.id, r.name]));
  return (
    <AppShell>
      <PageHeader title={company.name} description={company.status === "ACTIVE" ? "Active company" : "Suspended: its people cannot use the hub."} action={<Link href="/settings/companies" className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold">All companies</Link>} />
      <div className="max-w-4xl space-y-8">
        <CompanyControls key={company.name} id={company.id} name={company.name} status={company.status} canSuspend={!company.memberships.some((m) => m.user.isSystemAdmin)} />
        <section className="space-y-3">
          <h2 className="font-semibold">People</h2>
          {company.memberships.length === 0 ? (
            <p className="text-sm text-slate-600">Nobody has joined yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {company.memberships.map((m) => (
                <li key={m.id} className="px-5 py-3 text-sm">
                  <p className="truncate font-semibold">{m.user.name || m.user.email}</p>
                  <p className="truncate text-slate-600">{m.user.email} · {m.role.name}{m.user.status !== "ACTIVE" ? " · suspended" : ""}</p>
                </li>
              ))}
            </ul>
          )}
          {company.status === "ACTIVE" && (
            <CompanyInvitations
              companyId={company.id}
              roles={company.roles}
              invitations={company.invitations.map((i) => ({ id: i.id, name: i.name, email: i.email, role: roleName.get(i.roleId) ?? "", expired: i.expiresAt < now }))}
            />
          )}
        </section>
        <section className="space-y-3">
          <h2 className="font-semibold">Modules</h2>
          <ModulesClient companies={[{ id: company.id, name: company.name, active: resolveModules(Object.fromEntries(company.modules.map((m) => [m.moduleKey, m.enabled]))) }]} ownId={company.id} />
        </section>
      </div>
    </AppShell>
  );
}
