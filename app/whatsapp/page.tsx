import { moduleOffPage } from "@/lib/modules/page";
import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import StatusBadge from "@/components/ui/StatusBadge";
import ConnectWhatsAppButton from "@/components/whatsapp/ConnectWhatsAppButton";
import ManualNumberForm from "@/components/whatsapp/ManualNumberForm";
import RemoveNumberButton from "@/components/whatsapp/RemoveNumberButton";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

type NumberMeta = { isOnBizApp?: boolean; syncErrors?: string[]; qualityRating?: string | null };

export default async function Whatsapp() {
  const off = await moduleOffPage("whatsapp");
  if (off) return off;
  const session = await auth();
  const org = session?.user?.organizationId;
  const userId = session?.user?.id;
  const allowed = org && userId ? await hasOrgPermission(userId, org, "whatsapp.messages.view") : false;

  if (!allowed) {
    return (
      <AppShell>
        <PageHeader title="WhatsApp Numbers" description="Access permissions" />
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">
          Your workspace role does not include View WhatsApp Messages. Ask an administrator to grant whatsapp.messages.view under Team / Roles.
        </div>
      </AppShell>
    );
  }

  const canConnect = await hasOrgPermission(userId!, org!, "whatsapp.numbers.manage");
  const numbers = await prisma.socialAccount.findMany({
    // DISCONNECTED = removed from the hub (see /api/whatsapp/remove).
    where: { organizationId: org!, platform: "WHATSAPP", status: { not: "DISCONNECTED" } },
    select: { id: true, name: true, username: true, status: true, metadata: true, updatedAt: true, _count: { select: { supportConversations: true } } },
    orderBy: { name: "asc" },
  });

  const appId = process.env.META_APP_ID ?? "";
  const configId = process.env.META_WA_SIGNUP_CONFIG_ID ?? "";
  const action = canConnect ? (
    appId && configId ? (
      <ConnectWhatsAppButton appId={appId} configId={configId} />
    ) : (
      <span className="text-xs text-slate-500">Set META_WA_SIGNUP_CONFIG_ID to enable connecting numbers.</span>
    )
  ) : undefined;

  return (
    <AppShell>
      <PageHeader
        title="WhatsApp Numbers"
        description="WhatsApp Business numbers connected through the Cloud API. Staff can keep using the WhatsApp Business app on their phones."
        action={action}
      />
      <div className="mb-4 flex gap-3 text-sm">
        <Link href="/support/inbox" className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-700">Inbox</Link>
        <Link href="/whatsapp/templates" className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-700">Templates</Link>
      </div>
      <Panel>
        {numbers.length === 0 ? (
          <div className="p-6 text-sm text-slate-600">
            No WhatsApp numbers connected yet.{canConnect ? " Use + Add Number and confirm the connection in the WhatsApp Business app on the phone." : ""}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3">#</th>
                  <th className="px-5 py-3">Number Name</th>
                  <th className="px-5 py-3">Phone Number</th>
                  <th className="px-5 py-3">Mode</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {numbers.map((n, i) => {
                  const meta = (n.metadata ?? {}) as NumberMeta;
                  return (
                    <tr key={n.id}>
                      <td className="px-5 py-4">{i + 1}</td>
                      <td className="px-5 py-4 font-medium">{n.name}</td>
                      <td className="px-5 py-4 text-slate-600">{n.username ?? "-"}</td>
                      <td className="px-5 py-4">
                        <StatusBadge tone={meta.isOnBizApp ? "blue" : "slate"}>{meta.isOnBizApp ? "Business app + API" : "API only"}</StatusBadge>
                        {meta.syncErrors && meta.syncErrors.length > 0 && (
                          <p className="mt-1 max-w-xs text-xs text-amber-700">Sync issue: {meta.syncErrors.join("; ")}</p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge tone={n.status === "CONNECTED" ? "green" : n.status === "ERROR" ? "red" : "slate"}>
                          {n.status === "CONNECTED" ? "Connected" : n.status === "ERROR" ? "Error" : "Disconnected"}
                        </StatusBadge>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <Link href={"/support/inbox?account=" + n.id} className="text-xs font-semibold text-blue-600">Open inbox</Link>
                          {canConnect && <RemoveNumberButton accountId={n.id} name={n.name} phone={n.username} chats={n._count.supportConversations} />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {canConnect && <ManualNumberForm />}
    </AppShell>
  );
}
