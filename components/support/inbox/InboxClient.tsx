"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Info, X } from "lucide-react";
import { translator } from "@/lib/support/strings";
import AiModeBadge from "@/components/support/inbox/AiModeBadge";
import { LOCALE_COOKIE, type Locale } from "@/lib/appearance-presets";
import { usePolling } from "../usePolling";
import ChannelIcon from "./ChannelIcon";
import ConversationList, { type Tab } from "./ConversationList";
import ThreadView from "./ThreadView";
import CustomerPanel from "./CustomerPanel";
import { CommentDetail, CommentList, CommentPostPanel, type InboxComment } from "./Comments";
import { InboxOrderList, InboxTicketList } from "./OrdersTickets";
import { SoundToggleButton } from "@/components/support/SoundSettings";
import { useOffModules } from "@/components/layout/ModulesContext";
import type { Channel, Conversation, InboxAccount } from "./types";
import { setPreferenceCookie } from "@/lib/client-cookie";

type Banner = { id: string; text: string };

export default function InboxClient({
  accounts,
  canReply,
  initialLocale,
  initialConversationId,
  initialAccountId = "",
  initialTab,
  banners,
}: {
  accounts: InboxAccount[];
  canReply: boolean;
  initialLocale: Locale;
  initialConversationId: string;
  /** SocialAccount id from ?account= (links from the old Messenger/WhatsApp pages). */
  initialAccountId?: string;
  initialTab?: Tab;
  banners: Banner[];
}) {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const t = useMemo(() => translator(locale), [locale]);
  const [account, setAccount] = useState(() => {
    if (!initialAccountId) return "all";
    const forTab = accounts.find((a) => a.accountId === initialAccountId && (initialTab !== "comments" || a.channel === "FACEBOOK"));
    return (forTab ?? accounts.find((a) => a.accountId === initialAccountId))?.value ?? "all";
  });
  const [accountOpen, setAccountOpen] = useState(false);
  const offModules = useOffModules();
  const [tab, setTab] = useState<Tab>(() => {
    const needs = initialTab === "comments" ? "facebook" : initialTab === "orders" || initialTab === "tickets" ? "orders" : null;
    return !initialTab || (needs && offModules.includes(needs)) ? "messages" : initialTab;
  });
  const [channel, setChannel] = useState<Channel | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [unreplied, setUnreplied] = useState(0);
  const [selectedId, setSelectedId] = useState(initialConversationId);
  const [view, setView] = useState<"list" | "thread" | "details">(initialConversationId ? "thread" : "list");
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [ticketCount, setTicketCount] = useState(0);
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("support-dismissed-banners") || "[]");
      if (Array.isArray(saved) && saved.length) queueMicrotask(() => setDismissed(saved.map(String)));
    } catch {
      // ignore malformed local storage
    }
  }, []);

  const selectedAccount = accounts.find((a) => a.value === account) ?? null;

  const loadList = useCallback(async () => {
    if (tab !== "messages" && tab !== "unreplied") return true;
    const p = new URLSearchParams({ tab });
    const ch = selectedAccount ? selectedAccount.channel : channel;
    if (ch !== "ALL") p.set("channel", ch);
    if (selectedAccount) p.set("account", selectedAccount.accountId);
    if (debounced) p.set("q", debounced);
    const seq = ++requestSeq.current;
    const res = await fetch("/api/support/conversations?" + p.toString(), { cache: "no-store" });
    if (!res.ok) return false;
    const json = await res.json();
    if (seq !== requestSeq.current) return true; // a newer filter request superseded this one
    setConversations(json.conversations);
    setUnreplied(json.unrepliedCount);
    setLoaded(true);
    return true;
  }, [tab, channel, selectedAccount, debounced]);

  const live = usePolling(loadList, 12000, true);
  // Reload immediately when filters change (polling continues on its own schedule).
  useEffect(() => {
    void Promise.resolve().then(loadList);
  }, [loadList]);

  // Comments tab: Facebook comments read live from Meta, refreshed every 60s while the tab is open.
  const [comments, setComments] = useState<InboxComment[]>([]);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [commentErrors, setCommentErrors] = useState<string[]>([]);
  const [canReplyComments, setCanReplyComments] = useState(false);
  const [unrepliedComments, setUnrepliedComments] = useState(false);
  const [selectedCommentId, setSelectedCommentId] = useState("");
  const commentAccount = selectedAccount && selectedAccount.channel === "FACEBOOK" ? selectedAccount.accountId : "";
  const loadComments = useCallback(async () => {
    if (tab !== "comments") return true;
    const res = await fetch("/api/support/comments" + (commentAccount ? "?account=" + encodeURIComponent(commentAccount) : ""), { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCommentErrors([json.error || "Could not load comments"]);
      setCommentsLoaded(true);
      return res.status === 403;
    }
    setComments(json.comments ?? []);
    setCommentErrors(json.errors ?? []);
    setCanReplyComments(Boolean(json.canReply));
    setCommentsLoaded(true);
    return true;
  }, [tab, commentAccount]);
  usePolling(loadComments, 60000, tab === "comments");
  useEffect(() => {
    if (tab === "comments") void Promise.resolve().then(loadComments);
  }, [tab, loadComments]);
  const selectedComment = comments.find((c) => c.id === selectedCommentId) ?? null;

  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const [fallback, setFallback] = useState<Conversation | null>(null);
  // A conversation opened from a link may not be in the current filtered page: fetch it once.
  useEffect(() => {
    if (!selectedId || selected || fallback?.id === selectedId) return;
    let cancelled = false;
    void fetch(`/api/support/conversations/${selectedId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json?.conversation) setFallback(json.conversation);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, selected, fallback]);
  const current = selected ?? (fallback?.id === selectedId ? fallback : null);

  function choose(id: string) {
    setSelectedId(id);
    setView("thread");
    const url = new URL(window.location.href);
    url.searchParams.set("c", id);
    window.history.replaceState(null, "", url.pathname + url.search);
  }

  function changeLocale(next: Locale) {
    setLocale(next);
    setPreferenceCookie(LOCALE_COOKIE, next);
    router.refresh();
  }

  function dismiss(id: string) {
    const next = [...dismissed, id];
    setDismissed(next);
    localStorage.setItem("support-dismissed-banners", JSON.stringify(next));
  }

  const refresh = useCallback(() => void loadList(), [loadList]);
  const card = "min-h-0 overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm";

  return (
    <div className="flex h-[calc(100dvh-140px)] min-h-[560px] flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">{t("inbox")}</h1>
        <div className="relative">
          <button type="button" onClick={() => setAccountOpen(!accountOpen)} aria-expanded={accountOpen} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold shadow-sm">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent-600)] text-xs font-bold text-white">{(selectedAccount?.name || "A").charAt(0).toUpperCase()}</span>
            <span className="max-w-[220px] truncate">{selectedAccount ? selectedAccount.name : t("allAccounts")}</span>
            <ChevronDown size={15} className="text-slate-500" />
          </button>
          {accountOpen && (
            <div className="absolute left-0 top-full z-30 mt-2 max-h-80 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              {[{ value: "all", name: t("allAccounts"), detail: "", channel: "ALL" as const }, ...accounts].map((a) => (
                <button
                  key={a.value}
                  type="button"
                  onClick={() => {
                    setAccount(a.value);
                    setAccountOpen(false);
                    if (a.value !== "all") setChannel("ALL");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left text-sm hover:bg-slate-50"
                >
                  <ChannelIcon channel={a.channel} size={18} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{a.name}</span>
                    {a.detail && <span className="block truncate text-xs text-slate-500">{a.detail}</span>}
                  </span>
                  {account === a.value && <Check size={15} className="text-[var(--accent-600)]" />}
                </button>
              ))}
            </div>
          )}
        </div>
        {!offModules.includes("ai_care") && <AiModeBadge accountId={selectedAccount?.accountId ?? null} t={t} />}
        <div className="ml-auto">
          <SoundToggleButton t={t} />
        </div>
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold" role="group" aria-label="Language">
          {(["en", "bn"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={locale === l} onClick={() => changeLocale(l)} className={`rounded-md px-2.5 py-1 ${locale === l ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
              {l === "en" ? "EN" : "বাংলা"}
            </button>
          ))}
        </div>
      </div>

      {banners
        .filter((b) => !dismissed.includes(b.id))
        .map((b) => (
          <div key={b.id} className={`${view === "list" ? "flex" : "hidden lg:flex"} items-center gap-2 rounded-xl border border-[var(--accent-100)] bg-[var(--accent-50)] px-4 py-2.5 text-sm text-slate-700`}>
            <Info size={16} className="shrink-0 text-[var(--accent-600)]" />
            <span className="flex-1">{b.text}</span>
            <button type="button" onClick={() => dismiss(b.id)} aria-label={t("dismiss")} className="text-slate-500 hover:text-slate-800">
              <X size={16} />
            </button>
          </div>
        ))}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_320px]">
        <section className={`${card} ${view === "list" ? "flex" : "hidden lg:flex"} flex-col`} aria-label="Conversations">
          <ConversationList
            t={t}
            tab={tab}
            setTab={setTab}
            channel={selectedAccount ? selectedAccount.channel : channel}
            setChannel={(c) => {
              setChannel(c);
              setAccount("all");
            }}
            query={query}
            setQuery={setQuery}
            live={live}
            conversations={conversations}
            loaded={loaded}
            selectedId={selectedId}
            onSelect={choose}
            unrepliedCount={unreplied}
            ticketCount={ticketCount}
            ordersSlot={<InboxOrderList selectedConversationId={selectedId} onSelect={choose} />}
            ticketsSlot={<InboxTicketList selectedConversationId={selectedId} onSelect={choose} onCount={setTicketCount} />}
            commentsSlot={
              <CommentList
                t={t}
                comments={comments}
                loaded={commentsLoaded}
                errors={commentErrors}
                unrepliedOnly={unrepliedComments}
                setUnrepliedOnly={setUnrepliedComments}
                selectedId={selectedCommentId}
                onSelect={(id) => {
                  setSelectedCommentId(id);
                  setView("thread");
                }}
              />
            }
          />
        </section>
        <section className={`${card} ${view === "thread" ? "flex" : view === "details" ? "hidden xl:flex" : "hidden lg:flex"} flex-col`} aria-label="Conversation">
          {tab === "comments" ? (
            <CommentDetail key={selectedComment?.id ?? "none"} t={t} comment={selectedComment} canReply={canReplyComments} onBack={() => setView("list")} onChanged={() => void loadComments()} />
          ) : (
            <ThreadView key={current?.id ?? "none"} t={t} conversation={current} canReply={canReply} onBack={() => setView("list")} onShowDetails={() => setView("details")} onChanged={refresh} />
          )}
        </section>
        <section className={`${card} ${view === "details" ? "flex" : "hidden xl:flex"} flex-col`} aria-label="Customer details">
          {tab === "comments" ? (
            <CommentPostPanel t={t} comment={selectedComment} />
          ) : (
            <CustomerPanel key={current?.id ?? "none"} t={t} conversationId={current?.id ?? ""} canReply={canReply} onBack={() => setView("thread")} onChanged={refresh} />
          )}
        </section>
      </div>
    </div>
  );
}
