import { moduleOffPage } from "@/lib/modules/page";
import { supportPlatforms } from "@/lib/modules/server";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import NoAccess from "@/components/support/NoAccess";
import AiSetupClient from "@/components/support/arena/AiSetupClient";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { SETUP_TEXT } from "@/lib/support/ai-strings";

export const dynamic = "force-dynamic";

export default async function AiSetupPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const off = await moduleOffPage("ai_care");
  if (off) return off;
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure);
  if (!access) return <NoAccess title={SETUP_TEXT.title} permission="support.ai.configure" />;
  const [{ account }, accounts] = await Promise.all([
    searchParams,
    prisma.socialAccount.findMany({ where: { organizationId: access.organizationId, status: "CONNECTED", platform: { in: await supportPlatforms(access.organizationId) } }, select: { id: true, name: true, platform: true }, orderBy: [{ platform: "desc" }, { name: "asc" }] }),
  ]);
  const list = accounts.map((a) => ({ id: a.id, name: a.name, channel: a.platform as "FACEBOOK" | "WHATSAPP" }));
  return (
    <AppShell>
      <PageHeader title={SETUP_TEXT.title} description={SETUP_TEXT.description} />
      {list.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm">Connect a Facebook Page or WhatsApp number first.</div>
      ) : (
        <AiSetupClient accounts={list} initialAccountId={list.find((a) => a.id === account)?.id ?? list[0].id} isAdmin={access.isSystemAdmin} />
      )}
    </AppShell>
  );
}
