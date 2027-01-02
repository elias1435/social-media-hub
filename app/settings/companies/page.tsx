import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import CreateCompanyForm from "@/components/companies/CreateCompanyForm";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { resolveModules } from "@/lib/modules/registry";

export const dynamic = "force-dynamic";

export default async function CompaniesPage() {
  const session = await auth();
  if (!session?.user?.isSystemAdmin) {
    return (
      <AppShell>
        <PageHeader title="Companies" description="Access permissions" />
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">Only system administrators can manage companies.</div>
      </AppShell>
    );
  }
  const companies = await prisma.organization.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, status: true, modules: { select: { moduleKey: true, enabled: true } }, _count: { select: { memberships: true, socialAccounts: { where: { status: "CONNECTED" } } } } },
  });
  return (
    <AppShell>
      <PageHeader title="Companies" description="Each company has its own team, customers, chats and settings. No company can see another company's data." />
      <div className="max-w-4xl space-y-5">
        <CreateCompanyForm />
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {companies.map((c) => (
            <li key={c.id}>
              <Link href={`/settings/companies/${c.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.name}</p>
                  <p className="mt-0.5 text-sm text-slate-600">
                    People: {c._count.memberships} · Connected accounts: {c._count.socialAccounts} · Modules on: {resolveModules(Object.fromEntries(c.modules.map((m) => [m.moduleKey, m.enabled]))).length}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${c.status === "ACTIVE" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{c.status === "ACTIVE" ? "Active" : "Suspended"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}
