"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { useOffModules } from "@/components/layout/ModulesContext";
import type { ModuleKey } from "@/lib/modules/registry";
import { MessageCircle, MessageSquare, Search, ShoppingBag, MailWarning, Ticket, Wifi, WifiOff } from "lucide-react";
import type { StringKey } from "@/lib/support/strings";
import ChannelIcon, { channelLabel } from "./ChannelIcon";
import { displayName, timeAgo, type Channel, type Conversation } from "./types";

export type Tab = "messages" | "orders" | "unreplied" | "tickets" | "comments";

const TABS: Array<{ key: Tab; label: StringKey; icon: typeof MessageCircle; module?: ModuleKey }> = [
  { key: "messages", label: "tabMessages", icon: MessageCircle },
  { key: "orders", label: "tabOrders", icon: ShoppingBag, module: "orders" },
  { key: "unreplied", label: "tabUnreplied", icon: MailWarning },
  { key: "tickets", label: "tabTickets", icon: Ticket, module: "orders" },
  { key: "comments", label: "tabComments", icon: MessageSquare, module: "facebook" },
];

const CHIPS: Array<{ key: Channel | "ALL"; enabled: boolean; module?: ModuleKey }> = [
  { key: "ALL", enabled: true },
  { key: "FACEBOOK", enabled: true, module: "facebook" },
  { key: "INSTAGRAM", enabled: true, module: "instagram" },
  { key: "WHATSAPP", enabled: true, module: "whatsapp" },
  { key: "WEBSITE", enabled: false },
  { key: "CALL", enabled: false },
];

const TAG_TONE: Record<string, string> = {
  slate: "bg-slate-100 text-slate-700",
  blue: "bg-blue-50 text-blue-700",
  green: "bg-green-50 text-green-700",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-red-50 text-red-700",
  purple: "bg-purple-50 text-purple-700",
  pink: "bg-pink-50 text-pink-700",
};
export const tagTone = (color: string) => TAG_TONE[color] ?? TAG_TONE.slate;

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <MessageCircle size={44} strokeWidth={1.5} className="text-slate-400" />
      <p className="mt-3 font-semibold text-slate-800">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

export { EmptyState };

export default function ConversationList({
  t,
  tab,
  setTab,
  channel,
  setChannel,
  query,
  setQuery,
  live,
  conversations,
  loaded,
  selectedId,
  onSelect,
  unrepliedCount,
  commentsSlot,
  ordersSlot,
  ticketsSlot,
  ticketCount = 0,
}: {
  t: (k: StringKey) => string;
  tab: Tab;
  setTab: (t: Tab) => void;
  channel: Channel | "ALL";
  setChannel: (c: Channel | "ALL") => void;
  query: string;
  setQuery: (q: string) => void;
  live: boolean;
  conversations: Conversation[];
  loaded: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
  unrepliedCount: number;
  /** Comments tab content (list of Facebook comments), rendered in place of the placeholder. */
  commentsSlot?: ReactNode;
  /** Orders and Tickets tab content (Phase 4). */
  ordersSlot?: ReactNode;
  ticketsSlot?: ReactNode;
  ticketCount?: number;
}) {
  const offModules = useOffModules();
  const isOn = (x: { module?: ModuleKey }) => !x.module || !offModules.includes(x.module);
  const listTab = tab === "messages" || tab === "unreplied";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div role="tablist" className="grid auto-cols-fr grid-flow-col border-b border-slate-100 px-2 pt-2">
        {TABS.filter(isOn).map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          const badge = key === "unreplied" ? unrepliedCount : key === "tickets" ? ticketCount : 0;
          return (
            <button
              key={key}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => setTab(key)}
              className={`relative flex flex-col items-center gap-1 border-b-2 px-1 pb-2 pt-1 text-[11px] font-medium ${active ? "border-[var(--accent-600)] text-[var(--accent-600)]" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              <span className="relative">
                <Icon size={19} />
                {badge > 0 && (
                  <span className="absolute -right-2.5 -top-2 min-w-[17px] rounded-full bg-[var(--accent-600)] px-1 text-center text-[10px] font-bold leading-[17px] text-white">{badge > 99 ? "99+" : badge}</span>
                )}
              </span>
              <span className="truncate">{t(label)}</span>
            </button>
          );
        })}
      </div>

      {listTab ? (
        <>
          <div className="flex flex-wrap gap-1.5 px-3 pt-3">
            {CHIPS.filter(isOn).map(({ key, enabled }) => (
              <button
                key={key}
                type="button"
                disabled={!enabled}
                title={key === "ALL" ? t("chipAll") : channelLabel[key] + (enabled ? "" : " (later phase)")}
                aria-pressed={channel === key}
                onClick={() => setChannel(key)}
                className={`flex h-9 min-w-9 items-center justify-center rounded-xl px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-35 ${channel === key ? "bg-slate-200/80 text-slate-900" : "hover:bg-slate-100"}`}
              >
                {key === "ALL" ? t("chipAll") : <ChannelIcon channel={key} size={18} />}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 px-3 py-3">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
              <Search size={16} className="shrink-0 text-slate-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
            </label>
            <span className={`flex shrink-0 items-center gap-1 text-xs font-medium ${live ? "text-green-600" : "text-slate-400"}`} title={live ? t("live") : t("offline")}>
              {live ? <Wifi size={15} /> : <WifiOff size={15} />} {live ? t("live") : t("offline")}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loaded && conversations.length === 0 ? (
              <EmptyState title={t("noChats")} hint={t("noChatsHint")} />
            ) : (
              conversations.map((c) => {
                const name = displayName(c);
                const active = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelect(c.id)}
                    aria-current={active ? "true" : undefined}
                    className={`flex w-full items-start gap-3 border-l-4 px-3 py-3 text-left ${active ? "border-[var(--accent-600)] bg-[var(--accent-50)]" : "border-transparent hover:bg-slate-50"}`}
                  >
                    <span className="relative shrink-0">
                      {c.contactAvatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- Meta profile pictures come from changing CDN hosts.
                        <img src={c.contactAvatarUrl} alt="" className="h-11 w-11 rounded-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-600">{name.replace(/^\+/, "").charAt(0).toUpperCase()}</span>
                      )}
                      <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-0.5"><ChannelIcon channel={c.channel} size={15} /></span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className={`min-w-0 flex-1 truncate text-sm ${c.unreadCount ? "font-bold text-slate-900" : "font-semibold text-slate-800"}`}>{name}</span>
                        <span className="shrink-0 text-[11px] text-slate-400">{timeAgo(c.lastMessageAt)}</span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-xs text-slate-500">
                          {c.lastMessageDirection && c.lastMessageDirection !== "IN" ? "↩ " : ""}
                          {c.lastMessagePreview}
                        </span>
                        {c.unreadCount > 0 && <span className="min-w-[18px] rounded-full bg-[var(--accent-600)] px-1.5 text-center text-[10px] font-bold leading-[18px] text-white">{c.unreadCount}</span>}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                        <span className={`h-2 w-2 rounded-full ${c.aiEnabled && !c.aiPausedReason ? "bg-green-500" : "bg-slate-300"}`} title={c.aiEnabled && !c.aiPausedReason ? t("aiOn") : c.aiPausedReason ? t("aiPaused") : t("aiOff")} />
                        <span className="truncate">{c.assignedTo ? c.assignedTo.name : t("unassigned")}</span>
                        {c.tags.slice(0, 2).map((tag) => (
                          <span key={tag.id} className={`truncate rounded px-1.5 py-0.5 ${tagTone(tag.color)}`}>{tag.name}</span>
                        ))}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </>
      ) : tab === "orders" && ordersSlot ? (
        ordersSlot
      ) : tab === "tickets" && ticketsSlot ? (
        ticketsSlot
      ) : tab === "comments" && commentsSlot ? (
        commentsSlot
      ) : tab === "comments" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center text-sm text-slate-600">
          <MessageSquare size={40} strokeWidth={1.5} className="text-slate-400" />
          <p>{t("commentsHint")}</p>
          <Link href="/facebook/comments" className="rounded-lg bg-[var(--accent-600)] px-3 py-2 text-xs font-semibold text-white">{t("openComments")}</Link>
        </div>
      ) : (
        <EmptyState title={tab === "orders" ? t("tabOrders") : t("tabTickets")} hint={tab === "orders" ? t("comingOrders") : t("comingTickets")} />
      )}
    </div>
  );
}
