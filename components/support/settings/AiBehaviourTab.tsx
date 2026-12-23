"use client";
import { useEffect, useState } from "react";
import { useEnableAiConfirm } from "@/components/support/EnableAiDialog";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import AiScopePicker, { type ScopeAccount } from "@/components/support/settings/AiScopePicker";
import { AI_TEXT as T } from "@/lib/support/ai-strings";

type Slot = { day: number; from: string; to: string };
type Settings = {
  mode: "OFF" | "ON" | "SCHEDULE";
  schedule: Slot[];
  mergeWaitSeconds: number;
  replyLimitPerCustomer: number;
  humanTakeoverResumeHours: number | null;
  photoPolicy: string;
  unknownImageAction: string;
  unknownImageMessage: string;
  maxProductsPerReply: number;
  alwaysMentionDelivery: boolean;
  productTemplate: string;
  orderChangeWindowHours: number;
  monthlyCostCapUsd: number | null;
  onlyNewCustomers: boolean;
  newCustomersSince: string | null;
};
type Loaded = { settings: Settings; own: boolean; timezone: string; monthSpendUsd: number; providerReady: boolean };

const field = "mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm";

export default function AiBehaviourTab({ accounts }: { accounts: ScopeAccount[] }) {
  const [scope, setScope] = useState("org");
  const [data, setData] = useState<Loaded | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm: confirmEnable, dialog } = useEnableAiConfirm();

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/support/ai-settings?scope=${encodeURIComponent(scope)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: Loaded & { error?: string }) => {
        if (cancelled) return;
        if (j.error) return toast.error(j.error);
        setData(j);
        setForm(j.settings);
      });
    return () => {
      cancelled = true;
    };
  }, [scope]);

  if (!form || !data) return <p className="text-slate-400">Loading…</p>;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm({ ...form, [k]: v });

  async function save() {
    if (!form || !data) return;
    if (form.mode !== "OFF" && data.settings.mode === "OFF" && !(await confirmEnable(scope))) return;
    setBusy(true);
    const res = await fetch("/api/support/ai-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, ...form, humanTakeoverResumeHours: form.humanTakeoverResumeHours || null, monthlyCostCapUsd: form.monthlyCostCapUsd ?? "" }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error || "Could not save");
    setData({ ...data, settings: json.settings, own: true });
    setForm(json.settings);
    toast.success(T.saved);
  }

  async function removeOverride() {
    const res = await fetch(`/api/support/ai-settings?scope=${encodeURIComponent(scope)}`, { method: "DELETE" });
    if (!res.ok) return toast.error("Could not remove");
    setScope("org");
  }

  return (
    <div className="space-y-6">
      {dialog}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <AiScopePicker value={scope} onChange={setScope} accounts={accounts} />
        <div className="rounded-xl bg-slate-50 px-4 py-2 text-xs">
          <p className="text-slate-500">{T.spend}</p>
          <p className="text-lg font-bold">${data.monthSpendUsd.toFixed(4)}{form.monthlyCostCapUsd != null && <span className="text-xs font-normal text-slate-500"> / ${form.monthlyCostCapUsd}</span>}</p>
        </div>
      </div>
      {scope !== "org" && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          {data.own ? T.ownOverride : T.inherits}
          {data.own && <button type="button" onClick={() => void removeOverride()} className="font-semibold text-[var(--accent-700)] underline">{T.removeOverride}</button>}
        </p>
      )}
      {!data.providerReady && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{T.noProvider}</p>}

      <section>
        <h3 className="font-bold">{T.modeTitle}</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["OFF", "ON", "SCHEDULE"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={form.mode === m} onClick={() => set("mode", m)} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${form.mode === m ? (m === "OFF" ? "border-slate-900 bg-slate-900 text-white" : "border-[var(--accent-600)] bg-[var(--accent-600)] text-white") : "border-slate-200"}`}>
              {T.modes[m]}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">{T.modeHelp[form.mode]}</p>
        {form.mode === "SCHEDULE" && (
          <div className="mt-3 space-y-2 rounded-xl border border-slate-200 p-3">
            <p className="text-xs font-semibold text-slate-500">{T.schedule}: {data.timezone}</p>
            {form.schedule.map((s, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select value={s.day} onChange={(e) => set("schedule", form.schedule.map((x, j) => (j === i ? { ...x, day: Number(e.target.value) } : x)))} className="rounded-lg border border-slate-200 p-1.5 text-sm">
                  {T.days.map((d, n) => <option key={d} value={n}>{d}</option>)}
                </select>
                <input type="time" value={s.from} onChange={(e) => set("schedule", form.schedule.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} className="rounded-lg border border-slate-200 p-1.5 text-sm" />
                <span>→</span>
                <input type="time" value={s.to} onChange={(e) => set("schedule", form.schedule.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} className="rounded-lg border border-slate-200 p-1.5 text-sm" />
                <button type="button" onClick={() => set("schedule", form.schedule.filter((_, j) => j !== i))} className="p-1 text-slate-400 hover:text-red-600" aria-label="Remove"><Trash2 size={14} /></button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => set("schedule", [...form.schedule, { day: 5, from: "18:00", to: "09:00" }])} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold"><Plus size={12} /> {T.addSlot}</button>
              <button type="button" onClick={() => set("schedule", [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, from: "18:00", to: "10:00" })))} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">Every day 18:00 → 10:00</button>
            </div>
          </div>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <label>
          <span className="font-semibold">{T.mergeWait}</span>
          <input type="number" min={10} max={40} value={form.mergeWaitSeconds} onChange={(e) => set("mergeWaitSeconds", Number(e.target.value))} className={field} />
          <span className="text-xs text-slate-500">{T.mergeWaitHelp}</span>
        </label>
        <label>
          <span className="font-semibold">{T.replyLimit}</span>
          <input type="number" min={1} max={200} value={form.replyLimitPerCustomer} onChange={(e) => set("replyLimitPerCustomer", Number(e.target.value))} className={field} />
        </label>
        <div className="md:col-span-2">
          <span className="font-semibold">{T.resume}</span>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2"><input type="radio" checked={!form.humanTakeoverResumeHours} onChange={() => set("humanTakeoverResumeHours", null)} /> {T.resumeNever}</label>
            <label className="flex items-center gap-2"><input type="radio" checked={Boolean(form.humanTakeoverResumeHours)} onChange={() => set("humanTakeoverResumeHours", 12)} /> {T.resumeAfter}</label>
            {Boolean(form.humanTakeoverResumeHours) && <input type="number" min={1} max={720} value={form.humanTakeoverResumeHours ?? 12} onChange={(e) => set("humanTakeoverResumeHours", Number(e.target.value))} className="w-24 rounded-lg border border-slate-200 p-1.5 text-sm" />}
          </div>
        </div>
        <label>
          <span className="font-semibold">{T.photoPolicy}</span>
          <select value={form.photoPolicy} onChange={(e) => set("photoPolicy", e.target.value)} className={field}>
            {Object.entries(T.photoPolicies).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>
          <span className="font-semibold">{T.maxProducts}</span>
          <input type="number" min={1} max={10} value={form.maxProductsPerReply} onChange={(e) => set("maxProductsPerReply", Number(e.target.value))} className={field} />
        </label>
        <label className="md:col-span-2">
          <span className="font-semibold">{T.unknownImage}</span>
          <select value={form.unknownImageAction} onChange={(e) => set("unknownImageAction", e.target.value)} className={field}>
            {Object.entries(T.unknownImageActions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {form.unknownImageAction === "CUSTOM" && (
          <label className="md:col-span-2">
            <span className="font-semibold">{T.unknownImageMessage}</span>
            <textarea rows={2} value={form.unknownImageMessage} onChange={(e) => set("unknownImageMessage", e.target.value)} className={field} />
          </label>
        )}
        <label className="flex items-center gap-2 md:col-span-2">
          <input type="checkbox" checked={form.alwaysMentionDelivery} onChange={(e) => set("alwaysMentionDelivery", e.target.checked)} /> {T.mentionDelivery}
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={form.onlyNewCustomers} onChange={(e) => set("onlyNewCustomers", e.target.checked)} />
          <span>
            {T.onlyNew}
            <span className="block text-xs text-slate-500">{T.onlyNewHelp}{form.newCustomersSince ? " " + T.onlyNewSince + " " + new Date(form.newCustomersSince).toLocaleString() + "." : ""}</span>
          </span>
        </label>
        <label className="md:col-span-2">
          <span className="font-semibold">{T.productTemplate}</span>
          <textarea rows={3} value={form.productTemplate} onChange={(e) => set("productTemplate", e.target.value)} placeholder={"🛍 {name}\nPrice: ৳{price}\n{details}"} className={field + " font-mono"} />
          <span className="text-xs text-slate-500">{T.productTemplateHelp}</span>
        </label>
        <label>
          <span className="font-semibold">{T.costCap}</span>
          <input inputMode="decimal" value={form.monthlyCostCapUsd ?? ""} onChange={(e) => set("monthlyCostCapUsd", e.target.value === "" ? null : Number(e.target.value))} className={field} />
          <span className="text-xs text-slate-500">{T.costCapHelp}</span>
        </label>
        <label>
          <span className="font-semibold">{T.orderWindow}</span>
          <input type="number" min={0} max={720} value={form.orderChangeWindowHours} onChange={(e) => set("orderChangeWindowHours", Number(e.target.value))} className={field} />
        </label>
      </section>

      <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? "Saving…" : T.save}
      </button>
    </div>
  );
}
