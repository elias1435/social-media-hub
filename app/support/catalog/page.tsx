import { moduleOffPage } from "@/lib/modules/page";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import NoAccess from "@/components/support/NoAccess";
import CatalogClient from "@/components/support/catalog/CatalogClient";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { supportAccountOptions } from "@/lib/support/accounts";

export const dynamic = "force-dynamic";

export default async function SupportCatalogPage() {
  const off = await moduleOffPage("orders");
  if (off) return off;
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return <NoAccess title="Catalog" permission="support.ai.configure" />;
  const accounts = (await supportAccountOptions(access.organizationId)).filter((a) => a.channel !== "INSTAGRAM").map((a) => ({ id: a.accountId, name: a.name, channel: a.channel }));
  return (
    <AppShell>
      <PageHeader title="Catalog" description="Products and services the AI may offer. Prices come only from here, so keep them up to date." />
      <CatalogClient accounts={accounts} />
    </AppShell>
  );
}
