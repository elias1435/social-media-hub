import { moduleOffPage } from "@/lib/modules/page";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import TemplatesClient from "./TemplatesClient";

export const dynamic = "force-dynamic";

export default async function WhatsappTemplates() {
  const off = await moduleOffPage("whatsapp");
  if (off) return off;
  const session = await auth();
  const org = session?.user?.organizationId;
  const userId = session?.user?.id;
  const allowed = org && userId ? await hasOrgPermission(userId, org, "whatsapp.messages.view") : false;

  if (!allowed) {
    return (
      <AppShell>
        <PageHeader title="WhatsApp Templates" description="Access permissions" />
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">
          Your workspace role does not include View WhatsApp Messages. Ask an administrator to grant whatsapp.messages.view under Team / Roles.
        </div>
      </AppShell>
    );
  }

  const canManage = await hasOrgPermission(userId!, org!, "whatsapp.templates.manage");
  const accounts = await prisma.socialAccount.findMany({
    where: { organizationId: org!, platform: "WHATSAPP", status: "CONNECTED" },
    select: { id: true, name: true, username: true },
    orderBy: { name: "asc" },
  });

  return (
    <AppShell>
      <PageHeader title="WhatsApp Templates" description="Message templates are reviewed by Meta and are needed to message customers outside the 24-hour reply window." />
      {accounts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm">No WhatsApp numbers connected yet.</div>
      ) : (
        <TemplatesClient accounts={accounts.map((a) => ({ id: a.id, name: a.name, phone: a.username ?? "" }))} canManage={canManage} />
      )}
    </AppShell>
  );
}
