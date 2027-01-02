"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, RefreshCw, Trash2 } from "lucide-react";
import ChannelIcon from "@/components/support/inbox/ChannelIcon";
import { tagTone } from "@/components/support/inbox/ConversationList";
import AiBehaviourTab from "@/components/support/settings/AiBehaviourTab";
import BusinessProfileTab from "@/components/support/settings/BusinessProfileTab";
import LeadFieldsTab from "@/components/support/settings/LeadFieldsTab";
import OrdersTab from "@/components/support/settings/OrdersTab";
import FollowUpsTab from "@/components/support/settings/FollowUpsTab";
import CommentRulesTab from "@/components/support/settings/CommentRulesTab";
import CallsTab from "@/components/support/settings/CallsTab";
import SoundSettings from "@/components/support/SoundSettings";
import { useOffModules } from "@/components/layout/ModulesContext";
import type { ModuleKey } from "@/lib/modules/registry";
import { translator } from "@/lib/support/strings";

type Account = { value: string; accountId: string; channel: "FACEBOOK" | "INSTAGRAM" | "WHATSAPP"; name: string; detail: string };
type Tab = "channels" | "ai" | "business" | "leads" | "orders" | "followups" | "comments" | "calls" | "notifications" | "team" | "tags" | "replies";
const TAB_MODULE: Partial<Record<Tab, ModuleKey>> = { ai: "ai_care", business: "orders", leads: "orders", followups: "marketing", comments: "marketing", calls: "calls" };
const tEn = translator("en");

function PageStatus({ accountId }: { accountId: string }) {
  const [state, setState] = useState<{ live: boolean; fields: string[]; instagramUsername: string | null } | { error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/support/accounts/${accountId}/subscribe`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, json: await r.json().catch(() => ({})) }))
      .then(({ ok, json }) => {
        if (!cancelled) setState(ok ? json : { error: json.error || "Status unavailable" });
      });
    return () => {
      cancelled = true;
    };
  }, [accountId]);
  async function enable() {
    setBusy(true);
    const res = await fetch(`/api/support/accounts/${accountId}/subscribe`, { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error || "Could not enable the live inbox");
    toast.success("Live inbox enabled" + (json.instagramUsername ? " (Instagram @" + json.instagramUsername + " linked)" : ""));
    setState({ live: true, fields: [], instagramUsername: json.instagramUsername ?? null });
  }
  if (!state) return <span className="text-xs text-slate-400">Checking…</span>;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs">
      {"error" in state ? <span className="text-amber-700">{state.error}</span> : state.live ? <span className="rounded-full bg-green-50 px-2 py-0.5 font-semibold text-green-700">Live inbox on</span> : <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">Not subscribed</span>}
      <button type="button" disabled={busy} onClick={() => void enable()} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 font-semibold disabled:opacity-50">
        <RefreshCw size={12} /> {"error" in state || !state.live ? "Enable live inbox" : "Re-subscribe"}
      </button>
    </span>
  );
}

export default function SupportSettingsClient({
  visibility: initialVisibility,
  accounts,
  tags: initialTags,
  replies: initialReplies,
  initialTab,
}: {
  visibility: "ASSIGNED" | "ALL";
  accounts: Account[];
  tags: Array<{ id: string; name: string; color: string }>;
  replies: Array<{ id: string; title: string; body: string }>;
  initialTab?: string;
}) {
  const offModules = useOffModules();
  const isOn = (key: Tab) => !TAB_MODULE[key] || !offModules.includes(TAB_MODULE[key]);
  const [chosenTab, setTab] = useState<Tab>(initialTab === "ai" || initialTab === "business" || initialTab === "leads" || initialTab === "orders" || initialTab === "followups" || initialTab === "comments" || initialTab === "calls" || initialTab === "notifications" ? initialTab : "channels");
  const tab = isOn(chosenTab) ? chosenTab : "channels";
  const scopeAccounts = accounts.filter((a) => a.channel !== "INSTAGRAM").map((a) => ({ id: a.accountId, name: a.name, channel: a.channel }));
  const [visibility, setVisibility] = useState(initialVisibility);
  const [tags, setTags] = useState(initialTags);
  const [replies, setReplies] = useState(initialReplies);
  const [importing, setImporting] = useState("");
  const [importProgress, setImportProgress] = useState("");

  async function saveVisibility(next: "ASSIGNED" | "ALL") {
    const res = await fetch("/api/support/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inboxVisibility: next }) });
    if (!res.ok) return toast.error("Could not save");
    setVisibility(next);
    toast.success("Inbox visibility saved");
  }

  // The server imports in ~20-second chunks; keep calling with the cursor until it is done.
  async function runImport(a: Account) {
    setImporting(a.value);
    setImportProgress("");
    const total = { messages: 0, conversations: 0, notesCopied: 0, skipped: 0 };
    let cursor: string | null = null;
    let calls = 0;
    try {
      do {
        const res: Response = await fetch("/api/support/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: a.accountId, channel: a.channel, cursor }) });
        const json: { error?: string; cursor?: string | null; scanned?: number; result: { messages: number; conversations: number; notesCopied: number; skipped?: number } } | null = await res.json().catch(() => null);
        if (!res.ok || !json) {
          const why = json?.error || (res.status === 504 || res.status === 502 || !json ? "The server stopped answering (status " + res.status + "). Press the button again; messages already imported are skipped." : "Import failed");
          toast.error(why, { duration: 15000 });
          return;
        }
        total.messages += json.result.messages;
        total.conversations += json.result.conversations;
        total.notesCopied += json.result.notesCopied;
        total.skipped += json.result.skipped ?? 0;
        cursor = json.cursor ?? null;
        calls++;
        setImportProgress(`${json.scanned ?? 0} checked, ${total.messages} new`);
      } while (cursor && calls < 200);
      toast.success(
        `Imported ${total.messages} new messages` +
          (a.channel === "WHATSAPP" ? "" : ` from ${total.conversations} conversations`) +
          (total.notesCopied ? `, ${total.notesCopied} notes copied` : "") +
          (total.skipped ? `, ${total.skipped} could not be read` : "") +
          (total.messages === 0 ? ". Everything was already imported." : ""),
        { duration: 10000 },
      );
    } catch {
      toast.error("The connection dropped during the import. Press the button again; messages already imported are skipped.", { duration: 15000 });
    } finally {
      setImporting("");
      setImportProgress("");
    }
  }

  async function deleteTag(id: string) {
    if (!window.confirm("Delete this tag from every conversation?")) return;
    const res = await fetch("/api/support/tags?id=" + encodeURIComponent(id), { method: "DELETE" });
    if (res.ok) setTags((t) => t.filter((x) => x.id !== id));
  }

  async function deleteReply(id: string) {
    if (!window.confirm("Delete this saved reply?")) return;
    const res = await fetch("/api/support/saved-replies?id=" + encodeURIComponent(id), { method: "DELETE" });
    if (res.ok) setReplies((r) => r.filter((x) => x.id !== id));
  }

  const tabs = ([["channels", "Channels"], ["ai", "AI behaviour"], ["business", "Business profile"], ["leads", "Lead fields"], ["orders", "Orders & alerts"], ["followups", "Follow-ups"], ["comments", "Comment replies"], ["calls", "Voice & calls"], ["notifications", "Notifications"], ["team", "Team & visibility"], ["tags", "Tags"], ["replies", "Saved replies"]] as Array<[Tab, string]>).filter(([key]) => isOn(key));
  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 pt-2">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" type="button" aria-selected={tab === key} onClick={() => setTab(key)} className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === key ? "border-[var(--accent-600)] text-[var(--accent-600)]" : "border-transparent text-slate-500"}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="p-5 text-sm">
        {tab === "channels" && (
          <div className="space-y-3">
            <p className="text-slate-600">
              Enable the live inbox on each Page so new Messenger/Instagram messages arrive through the webhook. Also add the <b>messages</b> and <b>message_echoes</b> fields for the Page and Instagram products in the Meta app dashboard. Imports bring in recent history as read and never trigger AI.
            </p>
            {accounts.length === 0 && <p className="text-slate-500">No connected pages or numbers.</p>}
            {accounts.map((a) => (
              <div key={a.value} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 p-3">
                <ChannelIcon channel={a.channel} size={20} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{a.name}</p>
                  <p className="text-xs text-slate-500">{a.detail}</p>
                </div>
                {a.channel === "FACEBOOK" && <PageStatus accountId={a.accountId} />}
                <button type="button" disabled={importing !== ""} onClick={() => void runImport(a)} className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                  <Download size={13} /> {importing === a.value ? "Importing…" + (importProgress ? " " + importProgress : "") : a.channel === "WHATSAPP" ? "Copy WhatsApp history" : "Import recent chats"}
                </button>
              </div>
            ))}
          </div>
        )}
        {tab === "ai" && <AiBehaviourTab accounts={scopeAccounts} />}
        {tab === "business" && <BusinessProfileTab accounts={scopeAccounts} />}
        {tab === "leads" && <LeadFieldsTab />}
        {tab === "orders" && <OrdersTab />}
        {tab === "followups" && <FollowUpsTab accounts={scopeAccounts} />}
        {tab === "comments" && <CommentRulesTab accounts={scopeAccounts} />}
        {tab === "calls" && <CallsTab />}
        {tab === "notifications" && <SoundSettings t={tEn} />}
        {tab === "team" && (
          <fieldset className="space-y-3">
            <legend className="font-semibold">Who can see which conversations</legend>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
              <input type="radio" name="visibility" checked={visibility === "ASSIGNED"} onChange={() => void saveVisibility("ASSIGNED")} className="mt-1" />
              <span><b>Assigned only</b> (default). Agents see conversations assigned to them plus unassigned ones.</span>
            </label>
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
              <input type="radio" name="visibility" checked={visibility === "ALL"} onChange={() => void saveVisibility("ALL")} className="mt-1" />
              <span><b>Everyone sees all</b>. Anyone with support.inbox.view sees every conversation.</span>
            </label>
            <p className="text-xs text-slate-500">Managers and admins (support.ai.configure) and system admins always see every conversation.</p>
          </fieldset>
        )}
        {tab === "tags" && (
          <div className="flex flex-wrap gap-2">
            {tags.length === 0 && <p className="text-slate-500">Tags are created from the inbox customer panel.</p>}
            {tags.map((t) => (
              <span key={t.id} className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${tagTone(t.color)}`}>
                {t.name}
                <button type="button" onClick={() => void deleteTag(t.id)} aria-label={"Delete " + t.name}><Trash2 size={12} /></button>
              </span>
            ))}
          </div>
        )}
        {tab === "replies" && (
          <div className="space-y-2">
            {replies.length === 0 && <p className="text-slate-500">Saved replies are created from the inbox composer.</p>}
            {replies.map((r) => (
              <div key={r.id} className="flex items-start gap-3 rounded-xl border border-slate-100 p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{r.title}</p>
                  <p className="whitespace-pre-wrap text-xs text-slate-600">{r.body}</p>
                </div>
                <button type="button" onClick={() => void deleteReply(r.id)} aria-label={"Delete " + r.title} className="text-slate-400 hover:text-red-600"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
