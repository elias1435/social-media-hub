import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import NoAccess from "@/components/support/NoAccess";
import SupportSettingsClient from "@/components/support/settings/SupportSettingsClient";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { supportAccountOptions } from "@/lib/support/accounts";

export const dynamic = "force-dynamic";

export default async function SupportSettingsPage() {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return <NoAccess title="Support Settings" permission="support.ai.configure" />;
  const [setting, accounts, tags, replies] = await Promise.all([
    prisma.organizationSetting.findUnique({ where: { organizationId: access.organizationId }, select: { inboxVisibility: true } }),
    supportAccountOptions(access.organizationId),
    prisma.supportTag.findMany({ where: { organizationId: access.organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true, color: true } }),
    prisma.savedReply.findMany({ where: { organizationId: access.organizationId }, orderBy: { title: "asc" }, select: { id: true, title: true, body: true } }),
  ]);
  return (
    <AppShell>
      <PageHeader title="Support Settings" description="Channels, inbox visibility, tags and saved replies. AI behaviour settings arrive in Phase 2." />
      <SupportSettingsClient
        visibility={(setting?.inboxVisibility as "ASSIGNED" | "ALL" | undefined) ?? "ASSIGNED"}
        accounts={accounts}
        tags={tags}
        replies={replies}
      />
    </AppShell>
  );
}
