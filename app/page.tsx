import Link from "next/link";
import { BarChart3, CalendarClock, ChevronRight, Clock, Inbox, Link2, MessagesSquare, PenSquare, Plus, type LucideIcon } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import ChannelIcon from "@/components/support/inbox/ChannelIcon";
import AiStatusCard from "@/components/support/AiStatusCard";
import StatusBadge from "@/components/ui/StatusBadge";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { MODULE_KEYS, moduleOfPermission } from "@/lib/modules/registry";
import { activeModules } from "@/lib/modules/server";
import { getSupportAccess, visibleConversationWhere } from "@/lib/support/permissions";

export const dynamic = "force-dynamic";

const PLATFORM_LABEL: Record<string, string> = { FACEBOOK: "Facebook Page", INSTAGRAM: "Instagram", WHATSAPP: "WhatsApp", YOUTUBE: "YouTube", TIKTOK: "TikTok", TELEGRAM: "Telegram" };

/** "FACEBOOK_COMMENT_REPLIED" -> "Facebook comment replied" */
function readable(action: string) {
  const text = action.replace(/[._]/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function plural(n: number, one: string, many: string) {
  return n === 1 ? one : many;
}

export default async function Home() {
  const session = await auth();
  const user = session?.user;
  const org = user?.organizationId;
  const [grants, support, active] = org && user
    ? await Promise.all([
        prisma.rolePermission.findMany({ where: { role: { memberships: { some: { organizationId: org, userId: user.id } } } }, select: { permission: { select: { key: true } } } }),
        getSupportAccess(),
        activeModules(org),
      ])
    : [[], null, [...MODULE_KEYS]];
  const keys = new Set(grants.map((g) => g.permission.key));
  const can = (key: string) => {
    const moduleKey = moduleOfPermission(key);
    return (!moduleKey || active.includes(moduleKey)) && (Boolean(user?.isSystemAdmin) || keys.has(key));
  };

  const visible = support ? visibleConversationWhere(support) : null;
  const [accounts, scheduled, waiting, unread, activities, setting] = org
    ? await Promise.all([
        prisma.socialAccount.findMany({ where: { organizationId: org, status: { not: "DISCONNECTED" } }, select: { id: true, name: true, platform: true, status: true }, orderBy: [{ platform: "asc" }, { name: "asc" }] }),
        can("facebook.posts.view") ? prisma.automationJob.count({ where: { organizationId: org, kind: "INSTAGRAM_PHOTO", status: "PENDING" } }) : null,
        visible ? prisma.supportConversation.count({ where: { AND: [visible, { status: "OPEN", lastMessageDirection: "IN" }] } }) : null,
        visible ? prisma.supportConversation.count({ where: { AND: [visible, { unreadCount: { gt: 0 } }] } }) : null,
        can("activity_logs.view") ? prisma.activityLog.findMany({ where: { organizationId: org }, orderBy: { createdAt: "desc" }, take: 6, select: { id: true, action: true, createdAt: true, actor: { select: { name: true } } } }) : [],
        prisma.organizationSetting.findUnique({ where: { organizationId: org }, select: { timezone: true } }),
      ])
    : [[], null, null, null, [], null];

  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const senders = org && visible
    ? await prisma.supportMessage.groupBy({ by: ["senderType"], where: { organizationId: org, timestamp: { gte: weekAgo }, conversation: visible }, _count: { _all: true } })
    : [];
  const sent = (...types: string[]) => senders.filter((s) => types.includes(s.senderType)).reduce((sum, s) => sum + s._count._all, 0);
  const week = [
    { label: "Messages received", value: sent("CUSTOMER") },
    { label: "Answered by AI", value: sent("AI") },
    { label: "Answered by your team", value: sent("STAFF", "PHONE") },
  ];

  // Accounts that stopped working come first: they are what needs doing.
  const channels = [...accounts].sort((a, b) => Number(b.status === "ERROR") - Number(a.status === "ERROR"));
  const broken = channels.filter((a) => a.status === "ERROR").length;
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: setting?.timezone || "Asia/Dhaka" });

  const cards: { label: string; value: number; href: string; icon: LucideIcon }[] = [];
  if (waiting !== null) cards.push({ label: plural(waiting, "Customer waiting for a reply", "Customers waiting for a reply"), value: waiting, href: "/support/inbox", icon: Clock });
  if (unread !== null) cards.push({ label: plural(unread, "Unread chat", "Unread chats"), value: unread, href: "/support/inbox", icon: Inbox });
  if (scheduled !== null) cards.push({ label: plural(scheduled, "Scheduled Instagram post", "Scheduled Instagram posts"), value: scheduled, href: "/content-planner", icon: CalendarClock });
  if (can("social_accounts.view")) cards.push({ label: plural(accounts.length - broken, "Connected account", "Connected accounts"), value: accounts.length - broken, href: "/connected-accounts", icon: Link2 });

  const actions = [
    { label: "Create a post", href: "/post-video", icon: PenSquare, permission: "facebook.posts.create" },
    { label: "Open the inbox", href: "/support/inbox", icon: Inbox, permission: "support.inbox.view" },
    { label: "Answer comments", href: "/facebook/comments", icon: MessagesSquare, permission: "facebook.comments.view" },
    { label: "See analytics", href: "/analytics", icon: BarChart3, permission: "analytics.view" },
  ].filter((a) => can(a.permission));

  const card = "rounded-2xl border border-slate-200 bg-white";
  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Welcome back{user?.name ? ", " + user.name : ""}</h1>
          <p className="mt-1 text-sm text-slate-500">{user?.organizationName || "Your workspace"} today</p>
        </div>

        {cards.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {cards.map(({ label, value, href, icon: Icon }) => (
              <Link key={label} href={href} className={`${card} p-4 hover:border-slate-300 sm:p-5`}>
                <span className="flex items-center justify-between">
                  <span className="text-3xl font-semibold tracking-tight">{value}</span>
                  <Icon size={20} className="text-slate-400" />
                </span>
                <span className="mt-2 block text-sm text-slate-600">{label}</span>
              </Link>
            ))}
          </div>
        )}

        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {actions.map(({ label, href, icon: Icon }, i) => (
              <Link key={href} href={href} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${i === 0 ? "bg-[var(--accent-600)] text-white hover:bg-[var(--accent-700)]" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"}`}>
                <Icon size={17} />
                {label}
              </Link>
            ))}
          </div>
        )}

        {support && (
          <div className="grid gap-4 lg:grid-cols-2">
            {active.includes("ai_care") && <AiStatusCard canConfigure={support.canConfigure} />}
            <section className={`${card} p-5`}>
              <h2 className="font-semibold">Chats, last 7 days</h2>
              <dl className="mt-2 divide-y divide-slate-100">
                {week.map(({ label, value }) => (
                  <div key={label} className="flex items-center justify-between py-3 text-sm">
                    <dt className="text-slate-600">{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        )}

        <div className={`grid items-start gap-4 ${can("activity_logs.view") ? "lg:grid-cols-2" : ""}`}>
          <section className={`${card} p-5`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">Your channels</h2>
              {can("social_accounts.manage") && (
                <Link href="/connected-accounts/meta" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent-700)]">
                  <Plus size={16} />
                  Connect
                </Link>
              )}
            </div>
            {channels.length > 0 ? (
              <ul className="mt-2 divide-y divide-slate-100">
                {channels.map((a) => {
                  const known = a.platform === "FACEBOOK" || a.platform === "INSTAGRAM" || a.platform === "WHATSAPP" ? a.platform : "ALL";
                  const href = a.platform === "FACEBOOK" ? "/facebook/" + a.id : a.platform === "WHATSAPP" ? "/whatsapp" : "/connected-accounts";
                  return (
                    <li key={a.id}>
                      <Link href={href} className="group flex items-center gap-3 py-3 text-sm">
                        <ChannelIcon channel={known} size={22} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{a.name}</span>
                          <span className="block text-xs text-slate-500">{PLATFORM_LABEL[a.platform] ?? a.platform}</span>
                        </span>
                        {a.status === "ERROR" ? <StatusBadge tone="red">Reconnect</StatusBadge> : <StatusBadge tone="green">Connected</StatusBadge>}
                        <ChevronRight size={16} className="text-slate-300 group-hover:text-slate-500" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Nothing connected yet. Connect a Facebook Page to start posting and answering customers.</p>
            )}
          </section>

          {can("activity_logs.view") && (
            <section className={`${card} p-5`}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold">Recent activity</h2>
                <Link href="/activity-logs" className="text-sm font-semibold text-[var(--accent-700)]">See all</Link>
              </div>
              {activities.length > 0 ? (
                <ul className="mt-2 divide-y divide-slate-100">
                  {activities.map((a) => (
                    <li key={a.id} className="py-3 text-sm">
                      <span className="block font-medium">{readable(a.action)}</span>
                      <span className="block text-xs text-slate-500">{a.actor?.name || "System"}, {time.format(a.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No activity recorded yet.</p>
              )}
            </section>
          )}
        </div>
      </div>
    </AppShell>
  );
}
