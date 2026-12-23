"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import AiScopePicker, { type ScopeAccount } from "@/components/support/settings/AiScopePicker";
import { AUTOMATION_TEXT as T } from "@/lib/support/automation-strings";

type Rule = { enabled: boolean; delayMinutes: number; maxAttempts: number; message: string };

export default function FollowUpsTab({ accounts }: { accounts: ScopeAccount[] }) {
  const [scope, setScope] = useState("org");
  const [rule, setRule] = useState<Rule | null>(null);
  const [own, setOwn] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/support/followups?scope=" + encodeURIComponent(scope), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j) return;
        setRule(j.rule);
        setOwn(j.own);
      });
    return () => {
      cancelled = true;
    };
  }, [scope]);

  async function save() {
    if (!rule) return;
    setBusy(true);
    const res = await fetch("/api/support/followups", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, ...rule }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(j.error || "Could not save");
    setRule(j.rule);
    setOwn(true);
    toast.success(T.saved);
  }

  const input = "rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm";
  return (
    <div className="max-w-2xl space-y-4 text-sm">
      <h3 className="font-semibold text-slate-900">{T.followUpsTitle}</h3>
      <p className="text-slate-600">{T.followUpsHelp}</p>
      <div>
        <p className="mb-1 text-xs font-medium text-slate-600">{T.scope}</p>
        <AiScopePicker value={scope} onChange={setScope} accounts={accounts} />
        {!own && <p className="mt-1 text-xs text-amber-700">{T.usingOrg}</p>}
      </div>
      {rule && (
        <>
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={rule.enabled} onChange={(e) => setRule({ ...rule, enabled: e.target.checked })} /> {T.enabled}</label>
          <div className="flex flex-wrap gap-4">
            <label className="text-xs font-medium text-slate-600">{T.delay}<span className="mt-1 flex items-center gap-2"><input type="number" min={30} max={1380} value={rule.delayMinutes} onChange={(e) => setRule({ ...rule, delayMinutes: Number(e.target.value) })} className={input + " w-24"} /> {T.minutes}</span></label>
            <label className="text-xs font-medium text-slate-600">{T.attempts}<select value={rule.maxAttempts} onChange={(e) => setRule({ ...rule, maxAttempts: Number(e.target.value) })} className={input + " mt-1 block w-24"}>{[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          </div>
          <label className="block text-xs font-medium text-slate-600">
            {T.message}
            <textarea value={rule.message} rows={3} maxLength={1000} placeholder={T.messagePlaceholder} onChange={(e) => setRule({ ...rule, message: e.target.value })} className="mt-1 block w-full rounded-lg border border-slate-200 p-2.5 text-sm" />
            <span className="mt-1 block text-slate-500">{T.messageHelp}</span>
          </label>
          <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 font-semibold text-white disabled:opacity-50">{T.save}</button>
        </>
      )}
    </div>
  );
}
