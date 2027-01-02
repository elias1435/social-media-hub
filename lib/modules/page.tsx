import "server-only";
import { auth } from "@/auth";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { MODULES, type ModuleKey } from "@/lib/modules/registry";
import { hasModule } from "@/lib/modules/server";

/**
 * Call first in every page that belongs to a module:
 *   const off = await moduleOffPage("facebook"); if (off) return off;
 * Returns the "not switched on" page, or null when the module is on (or nobody is signed in: the page handles that).
 */
export async function moduleOffPage(key: ModuleKey) {
  const organizationId = (await auth())?.user?.organizationId;
  if (!organizationId || (await hasModule(organizationId, key))) return null;
  const { name, available } = MODULES[key];
  return (
    <AppShell>
      <PageHeader title={name} description={available ? "This module is switched off for your company." : "This module is not ready yet."} />
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        {available ? "Your data is kept. Ask your system administrator to switch the module on under Settings, Modules." : "We are still building it. It will appear in the menu when it is ready."}
      </div>
    </AppShell>
  );
}
