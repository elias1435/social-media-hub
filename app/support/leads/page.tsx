import { moduleOffPage } from "@/lib/modules/page";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import NoAccess from "@/components/support/NoAccess";
import LeadsClient from "@/components/support/orders/LeadsClient";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { ORDER_TEXT } from "@/lib/support/order-strings";

export const dynamic = "force-dynamic";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const off = await moduleOffPage("orders");
  if (off) return off;
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return <NoAccess title={ORDER_TEXT.leadsTitle} permission="support.leads.manage" />;
  const { order } = await searchParams;
  return (
    <AppShell>
      <PageHeader title={ORDER_TEXT.leadsTitle} description={ORDER_TEXT.leadsDescription} />
      <LeadsClient initialOrderId={typeof order === "string" ? order : ""} />
    </AppShell>
  );
}
