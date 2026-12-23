"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ORDER_TEXT as T } from "@/lib/support/order-strings";

type View = { orderTemplate: string; defaultTemplate: string; placeholders: string[]; preview: string; waitingAlertMinutes: number | null; chatSummariesEnabled: boolean };

export default function OrdersTab() {
  const [view, setView] = useState<View | null>(null);
  const [template, setTemplate] = useState("");
  const [waiting, setWaiting] = useState("");
  const [summaries, setSummaries] = useState(true);
  const [busy, setBusy] = useState(false);

  function apply(v: View) {
    setView(v);
    setTemplate(v.orderTemplate || v.defaultTemplate);
    setWaiting(v.waitingAlertMinutes == null ? "" : String(v.waitingAlertMinutes));
    setSummaries(v.chatSummariesEnabled);
  }

  useEffect(() => {
    void fetch("/api/support/order-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => v && apply(v));
  }, []);

  async function save() {
    if (!view) return;
    setBusy(true);
    const res = await fetch("/api/support/order-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderTemplate: template.trim() === view.defaultTemplate.trim() ? "" : template, waitingAlertMinutes: waiting.trim() === "" ? null : Number(waiting), chatSummariesEnabled: summaries }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(j.error || "Could not save");
    apply(j);
    toast.success(T.saved);
  }

  if (!view) return <p className="text-sm text-slate-500">…</p>;
  return (
    <div className="grid max-w-5xl gap-6 text-sm lg:grid-cols-2">
      <section className="space-y-2">
        <h3 className="font-semibold text-slate-900">{T.templateTitle}</h3>
        <p className="text-xs text-slate-600">{T.templateHelp}</p>
        <textarea value={template} rows={14} maxLength={3000} onChange={(e) => setTemplate(e.target.value)} className="w-full rounded-lg border border-slate-200 p-2.5 font-mono text-xs" />
        <p className="text-xs text-slate-500">{T.templatePlaceholders}: {view.placeholders.map((p) => <code key={p} className="mr-1 rounded bg-slate-100 px-1">{`{{${p}}}`}</code>)}</p>
        <button type="button" onClick={() => setTemplate(view.defaultTemplate)} className="text-xs font-semibold text-[var(--accent-600)]">{T.templateReset}</button>
      </section>
      <section className="space-y-5">
        <div>
          <h3 className="font-semibold text-slate-900">{T.preview}</h3>
          <div className="mt-2 max-w-sm whitespace-pre-wrap rounded-2xl rounded-tl-sm bg-green-50 p-3 text-[13px] text-slate-800 shadow-sm">{view.preview}</div>
          <p className="mt-1 text-[11px] text-slate-400">Preview updates after saving.</p>
        </div>
        <div>
          <h3 className="font-semibold text-slate-900">{T.waitingTitle}</h3>
          <p className="text-xs text-slate-600">{T.waitingHelp}</p>
          <label className="mt-2 flex items-center gap-2"><input value={waiting} inputMode="numeric" placeholder="off" onChange={(e) => setWaiting(e.target.value.replace(/[^\d]/g, ""))} className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5" /> {T.minutes}</label>
        </div>
        <div>
          <label className="flex items-center gap-2 font-semibold text-slate-900"><input type="checkbox" checked={summaries} onChange={(e) => setSummaries(e.target.checked)} /> {T.summariesToggle}</label>
          <p className="mt-1 text-xs text-slate-600">{T.summariesHelp}</p>
        </div>
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 font-semibold text-white disabled:opacity-50">{T.save}</button>
      </section>
    </div>
  );
}
