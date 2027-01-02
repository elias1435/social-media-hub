import { moduleOffPage } from "@/lib/modules/page";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import NoAccess from "@/components/support/NoAccess";
import SupportSettingsClient from "@/components/support/settings/SupportSettingsClient";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { supportAccountOptions } from "@/lib/support/accounts";

export const dynamic = "force-dynamic";

export default async function SupportSettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const off = await moduleOffPage("inbox");
  if (off) return off;
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return <NoAccess title="Support Settings" permission="support.ai.configure" />;
  const [{ tab }, setting, accounts, tags, replies] = await Promise.all([
    searchParams,
    prisma.organizationSetting.findUnique({ where: { organizationId: access.organizationId }, select: { inboxVisibility: true } }),
    supportAccountOptions(access.organizationId),
    prisma.supportTag.findMany({ where: { organizationId: access.organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true, color: true } }),
    prisma.savedReply.findMany({ where: { organizationId: access.organizationId }, orderBy: { title: "asc" }, select: { id: true, title: true, body: true } }),
  ]);
  return (
    <AppShell>
      <PageHeader title="Support Settings" description="Channels, AI behaviour, business profile, phone line, inbox visibility, tags and saved replies." />
      <SupportSettingsClient
        visibility={(setting?.inboxVisibility as "ASSIGNED" | "ALL" | undefined) ?? "ASSIGNED"}
        accounts={accounts}
        tags={tags}
        replies={replies}
        initialTab={tab}
      />
    </AppShell>
  );
}
