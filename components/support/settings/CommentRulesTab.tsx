"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import type { ScopeAccount } from "@/components/support/settings/AiScopePicker";
import { AUTOMATION_TEXT as T } from "@/lib/support/automation-strings";

type Rule = { id?: string; name: string; socialAccountId: string; postId: string | null; keywords: string[]; publicReply: string; privateReply: string; enabled: boolean; stats?: Record<string, number> };

export default function CommentRulesTab({ accounts }: { accounts: ScopeAccount[] }) {
  const pages = accounts.filter((a) => a.channel === "FACEBOOK");
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [edit, setEdit] = useState<(Rule & { keywordText: string }) | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch("/api/support/comment-rules", { cache: "no-store" });
    if (res.ok) setRules((await res.json()).rules);
  }
  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  async function save(rule: Rule & { keywordText?: string }) {
    setBusy(true);
    const body = { ...rule, keywords: rule.keywordText !== undefined ? rule.keywordText : rule.keywords };
    const res = await fetch(rule.id ? `/api/support/comment-rules/${rule.id}` : "/api/support/comment-rules", { method: rule.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(j.error || "Could not save");
    toast.success(T.saved);
    setEdit(null);
    await load();
  }

  async function remove(id: string) {
    const res = await fetch(`/api/support/comment-rules/${id}`, { method: "DELETE" });
    if (!res.ok) return toast.error("Could not delete");
    setEdit(null);
    await load();
  }

  const input = "mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm";
  return (
    <div className="max-w-3xl space-y-4 text-sm">
      <h3 className="font-semibold text-slate-900">{T.commentsTitle}</h3>
      <p className="text-slate-600">{T.commentsHelp}</p>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{T.commentsPermission}</p>
      {pages.length === 0 && <p className="text-slate-500">Connect a Facebook Page first.</p>}
      <div className="space-y-2">
        {rules && rules.length === 0 && !edit && <p className="text-slate-500">{T.noRules}</p>}
        {(rules ?? []).map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 p-3">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900">{r.name}</span>
              <span className="block truncate text-xs text-slate-500">{pages.find((p) => p.id === r.socialAccountId)?.name ?? "Page"} · {r.postId ? "post " + r.postId : "all posts"} · {r.keywords.length ? r.keywords.join(", ") : "any comment"}</span>
              <span className="block text-[11px] text-slate-400">{T.stats(r.stats?.REPLIED ?? 0, r.stats?.SKIPPED_EXISTING ?? 0, r.stats?.FAILED ?? 0)}</span>
            </span>
            <label className="flex items-center gap-1.5 text-xs font-semibold"><input type="checkbox" checked={r.enabled} disabled={busy} onChange={(e) => void save({ ...r, enabled: e.target.checked })} /> {r.enabled ? T.ruleOn : T.ruleOff}</label>
            <button type="button" onClick={() => setEdit({ ...r, keywordText: r.keywords.join(", ") })} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold">Edit</button>
          </div>
        ))}
      </div>
      {!edit && pages.length > 0 && (
        <button type="button" onClick={() => setEdit({ name: "", socialAccountId: pages[0].id, postId: null, keywords: [], keywordText: "", publicReply: "", privateReply: "", enabled: false })} className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 font-semibold"><Plus size={14} /> {T.newRule}</button>
      )}
      {edit && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-600">{T.ruleName}<input value={edit.name} maxLength={120} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={input} /></label>
            <label className="text-xs font-medium text-slate-600">{T.page}<select value={edit.socialAccountId} onChange={(e) => setEdit({ ...edit, socialAccountId: e.target.value })} className={input}>{pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="text-xs font-medium text-slate-600">{T.postId}<input value={edit.postId ?? ""} onChange={(e) => setEdit({ ...edit, postId: e.target.value || null })} className={input} /><span className="mt-1 block font-normal text-slate-500">{T.postIdHelp}</span></label>
            <label className="text-xs font-medium text-slate-600">{T.keywords}<input value={edit.keywordText} placeholder="price, dam, koto" onChange={(e) => setEdit({ ...edit, keywordText: e.target.value })} className={input} /><span className="mt-1 block font-normal text-slate-500">{T.keywordsHelp}</span></label>
          </div>
          <label className="block text-xs font-medium text-slate-600">{T.publicReply}<textarea rows={2} maxLength={2000} value={edit.publicReply} placeholder={T.replyPlaceholder} onChange={(e) => setEdit({ ...edit, publicReply: e.target.value })} className={input} /></label>
          <label className="block text-xs font-medium text-slate-600">{T.privateReply}<textarea rows={2} maxLength={2000} value={edit.privateReply} onChange={(e) => setEdit({ ...edit, privateReply: e.target.value })} className={input} /></label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} /> {T.ruleOn}</label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void save(edit)} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 font-semibold text-white disabled:opacity-50">{T.save}</button>
            <button type="button" onClick={() => setEdit(null)} className="rounded-lg border border-slate-200 px-3 py-2 font-semibold">{T.cancel}</button>
            {edit.id && <button type="button" onClick={() => void remove(edit.id!)} className="ml-auto rounded-lg px-3 py-2 font-semibold text-red-600 hover:bg-red-50">{T.delete}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
