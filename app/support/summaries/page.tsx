import { moduleOffPage } from "@/lib/modules/page";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import NoAccess from "@/components/support/NoAccess";
import SummariesClient from "@/components/support/summaries/SummariesClient";
import { getSupportAccess } from "@/lib/support/permissions";
import { ORDER_TEXT } from "@/lib/support/order-strings";

export const dynamic = "force-dynamic";

export default async function SummariesPage() {
  const off = await moduleOffPage("ai_care");
  if (off) return off;
  const access = await getSupportAccess();
  if (!access) return <NoAccess title={ORDER_TEXT.summariesTitle} permission="support.inbox.view" />;
  return (
    <AppShell>
      <PageHeader title={ORDER_TEXT.summariesTitle} description={ORDER_TEXT.summariesDescription} />
      <SummariesClient />
    </AppShell>
  );
}
