import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";

export default function NoAccess({ title, permission }: { title: string; permission: string }) {
  return (
    <AppShell>
      <PageHeader title={title} description="Access permissions" />
      <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">
        Your workspace role does not include this Support Suite page. Ask an administrator to grant {permission} under Team / Roles.
      </div>
    </AppShell>
  );
}
