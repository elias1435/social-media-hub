import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import AppearanceForm from "@/components/settings/AppearanceForm";
import { auth } from "@/auth";
import { getAppearance } from "@/lib/appearance";

export const dynamic = "force-dynamic";

export default async function AppearancePage() {
  const session = await auth();
  if (!session?.user?.isSystemAdmin) {
    return (
      <AppShell>
        <PageHeader title="Appearance" description="Access permissions" />
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">Only system administrators can change the app&apos;s appearance.</div>
      </AppShell>
    );
  }
  const appearance = await getAppearance();
  return (
    <AppShell>
      <PageHeader title="Appearance" description="App-wide UI/UX defaults. Each person can still collapse the sidebar and switch EN/বাংলা for themselves." />
      <AppearanceForm initial={appearance} />
    </AppShell>
  );
}
