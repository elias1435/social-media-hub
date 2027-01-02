import { moduleOffPage } from "@/lib/modules/page";
import Link from "next/link";
import { Bot, CircleCheck, Circle, Inbox, MailWarning, MessageCircle, Settings2 } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import NoAccess from "@/components/support/NoAccess";
import ChannelIcon from "@/components/support/inbox/ChannelIcon";
import AiStatusCard from "@/components/support/AiStatusCard";
import Tour from "@/components/support/Tour";
import SupportInsights from "@/components/support/SupportInsights";
import { supportAnalytics } from "@/lib/support/analytics";
import { prisma } from "@/lib/prisma";
import { activeModules } from "@/lib/modules/server";
import { getSupportAccess, visibleConversationWhere } from "@/lib/support/permissions";
import { supportAccountOptions } from "@/lib/support/accounts";

export const dynamic = "force-dynamic";

function hoursAgo(h: number) {
  return new Date(Date.now() - h * 3600 * 1000);
}

export default async function SupportDashboard() {
  const off = await moduleOffPage("inbox");
  if (off) return off;
  const access = await getSupportAccess();
  if (!access) return <NoAccess title="Support" permission="support.inbox.view" />;
  const org = access.organizationId;
  const active = await activeModules(org);
  const visible = visibleConversationWhere(access);
  const since = hoursAgo(24);
  const [accounts, open, unreplied, unread, inbound24h, outbound24h, perChannel] = await Promise.all([
    supportAccountOptions(org),
    prisma.supportConversation.count({ where: { AND: [visible, { status: "OPEN" }] } }),
    prisma.supportConversation.count({ where: { AND: [visible, { status: "OPEN", lastMessageDirection: "IN" }] } }),
    prisma.supportConversation.count({ where: { AND: [visible, { unreadCount: { gt: 0 } }] } }),
    prisma.supportMessage.count({ where: { organizationId: org, direction: "IN", timestamp: { gte: since } } }),
    prisma.supportMessage.count({ where: { organizationId: org, direction: { not: "IN" }, timestamp: { gte: since } } }),
    prisma.supportConversation.groupBy({ by: ["socialAccountId", "channel"], where: { organizationId: org }, _count: { _all: true } }),
  ]);
  const pages = accounts.filter((a) => a.channel === "FACEBOOK");
  const pageRows = await prisma.socialAccount.findMany({ where: { organizationId: org, platform: "FACEBOOK", status: "CONNECTED" }, select: { metadata: true } });
  const subscribed = pageRows.filter((p) => Boolean((p.metadata as { inboxSubscribedAt?: string } | null)?.inboxSubscribedAt)).length;
  const stats = [
    { label: "Open conversations", value: open, icon: Inbox },
    { label: "Waiting for reply", value: unreplied, icon: MailWarning },
    { label: "Unread", value: unread, icon: MessageCircle },
    { label: "Messages in / out (24h)", value: inbound24h + " / " + outbound24h, icon: MessageCircle },
  ];
  const [catalogCount, profileCount, aiOnCount, arenaTested] = await Promise.all([
    prisma.catalogItem.count({ where: { organizationId: access.organizationId, active: true } }),
    prisma.businessProfile.count({ where: { organizationId: access.organizationId } }),
    prisma.aiSettings.count({ where: { organizationId: access.organizationId, mode: { not: "OFF" } } }),
    prisma.activityLog.count({ where: { organizationId: access.organizationId, action: "SUPPORT_ARENA_TESTED" } }),
  ]);
  const steps = [
    { label: "Connect a channel", done: accounts.length > 0, href: "/connected-accounts" },
    { label: "Enable the live inbox on your Pages", done: pages.length > 0 && subscribed >= pages.length, href: "/support/settings" },
    { label: "Import recent conversations", done: perChannel.length > 0, href: "/support/settings" },
    { label: "Add services/products to the catalog", done: catalogCount > 0, href: "/support/catalog", module: "orders" as const },
    { label: "Fill in the business profile", done: profileCount > 0, href: "/support/settings?tab=business", module: "orders" as const },
    { label: "Test the AI in AI Setup", done: arenaTested > 0, href: "/support/ai-setup", module: "ai_care" as const },
    { label: "Turn on AI auto-replies", done: aiOnCount > 0, href: "/support/ai-setup", module: "ai_care" as const },
  ].filter((s) => !s.module || active.includes(s.module));
  // Phase 5: dashboard analytics (team performance for people who manage Support).
  const insights = await supportAnalytics(org, { includeTeam: access.canConfigure });
  const pct = Math.round((steps.filter((s) => s.done).length / steps.length) * 100);
  return (
    <AppShell>
      <PageHeader
        title="Support"
        description="Customer conversations from Facebook, Instagram and WhatsApp in one place."
        action={
          <div className="flex gap-2">
            {access.canConfigure && active.includes("ai_care") && <Link href="/support/ai-setup" className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold"><Bot size={16} /> AI Setup</Link>}
            {access.canConfigure && <Link href="/support/settings" className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold"><Settings2 size={16} /> Settings</Link>}
            <Link href="/support/inbox" data-tour="open-inbox" className="flex items-center gap-2 rounded-lg bg-[var(--accent-600)] px-4 py-2 text-sm font-semibold text-white"><Inbox size={16} /> Open inbox</Link>
          </div>
        }
      />
      <Tour
        tourKey="support-overview"
        steps={[
          { selector: "[data-tour='setup']", title: "Your setup checklist", body: "Follow these steps from top to bottom. Each open step links to the page where you finish it." },
          { selector: "[data-tour='open-inbox']", title: "One inbox", body: "Messenger, Instagram and WhatsApp chats and Facebook comments are all answered from the Inbox." },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <Icon size={20} className="text-[var(--accent-600)]" />
            <p className="mt-3 text-2xl font-bold">{value}</p>
            <p className="text-xs text-slate-500">{label}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section data-tour="setup" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Setup progress</h2>
            <span className="text-sm font-semibold text-[var(--accent-600)]">{pct}%</span>
          </div>
          <div className="mt-3 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-[var(--accent-600)]" style={{ width: pct + "%" }} /></div>
          <ul className="mt-4 space-y-2.5 text-sm">
            {steps.map((s) => (
              <li key={s.label} className="flex items-center gap-2.5">
                {s.done ? <CircleCheck size={18} className="text-green-600" /> : <Circle size={18} className="text-slate-300" />}
                {s.href && !s.done ? <Link href={s.href} className="font-medium text-[var(--accent-700)] hover:underline">{s.label}</Link> : <span className={s.done ? "text-slate-500 line-through" : "text-slate-500"}>{s.label}</span>}
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold">Channels</h2>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {accounts.length === 0 && <p className="py-3 text-slate-500">No connected pages or numbers yet.</p>}
            {accounts.map((a) => (
              <div key={a.value} className="flex items-center gap-3 py-2.5">
                <ChannelIcon channel={a.channel} size={18} />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                <span className="text-xs text-slate-500">{perChannel.find((p) => p.channel === a.channel && p.socialAccountId === a.accountId)?._count._all ?? 0} chats</span>
              </div>
            ))}
          </div>
        </section>
        {active.includes("ai_care") && <AiStatusCard canConfigure={access.canConfigure} />}
      </div>
      <SupportInsights data={insights} showTeam={access.canConfigure} />
    </AppShell>
  );
}
