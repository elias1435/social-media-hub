import { moduleOffPage } from "@/lib/modules/page";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import WhatsappInboxClient from "./WhatsappInboxClient";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function WhatsappInbox({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const off = await moduleOffPage("whatsapp");
  if (off) return off;
  const { account } = await searchParams;
  const session = await auth();
  const org = session?.user?.organizationId;
  const userId = session?.user?.id;
  const allowed = org && userId ? await hasOrgPermission(userId, org, "whatsapp.messages.view") : false;
  // One inbox: anyone who can use the Support inbox is sent there (old page stays for roles without it).
  if (org && userId && (await hasOrgPermission(userId, org, "support.inbox.view"))) redirect("/support/inbox" + (account ? "?account=" + encodeURIComponent(account) : ""));

  if (!allowed) {
    return (
      <AppShell>
        <PageHeader title="WhatsApp Inbox" description="Access permissions" />
        <div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">
          Your workspace role does not include View WhatsApp Messages. Ask an administrator to grant whatsapp.messages.view under Team / Roles.
        </div>
      </AppShell>
    );
  }

  const canReply = await hasOrgPermission(userId!, org!, "whatsapp.messages.reply");
  const accounts = await prisma.socialAccount.findMany({
    where: { organizationId: org!, platform: "WHATSAPP", status: "CONNECTED" },
    select: { id: true, name: true, username: true },
    orderBy: { name: "asc" },
  });
  const initialAccountId = accounts.find((a) => a.id === account)?.id ?? accounts[0]?.id ?? "";

  return (
    <AppShell>
      <PageHeader title="WhatsApp Inbox" description="Shared WhatsApp conversations for your customer care team. Messages sent from the phone app appear here too." />
      {accounts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm">No WhatsApp numbers connected yet. Connect one on the WhatsApp Numbers page.</div>
      ) : (
        <WhatsappInboxClient
          accounts={accounts.map((a) => ({ id: a.id, name: a.name, phone: a.username ?? "" }))}
          initialAccountId={initialAccountId}
          canReply={canReply}
        />
      )}
    </AppShell>
  );
}
