import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import AiProvidersClient from "@/components/settings/AiProvidersClient";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { serializeProvider } from "@/lib/ai/admin";

export const dynamic = "force-dynamic";

export default async function AiProvidersPage() {
  const session = await auth();
  if (!session?.user?.isSystemAdmin) {
    return (
      <AppShell>
        <PageHeader title="AI providers" description="Access permissions" />
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">Only system administrators can manage AI providers and API keys.</div>
      </AppShell>
    );
  }
  const providers = await prisma.aiProvider.findMany({ orderBy: [{ priority: "asc" }, { createdAt: "asc" }] });
  return (
    <AppShell>
      <PageHeader title="AI providers" description="API keys are stored encrypted and never shown again. The first enabled provider (lowest priority number) answers by default; the next one is the fallback." />
      <AiProvidersClient initial={providers.map(serializeProvider)} />
    </AppShell>
  );
}
