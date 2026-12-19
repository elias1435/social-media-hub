"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import AiScopePicker, { type ScopeAccount } from "@/components/support/settings/AiScopePicker";
import { AI_TEXT, PROFILE_TEXT as T } from "@/lib/support/ai-strings";

type Profile = Record<string, string | boolean>;
const field = "mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm";

export default function BusinessProfileTab({ accounts }: { accounts: ScopeAccount[] }) {
  const [scope, setScope] = useState("org");
  const [form, setForm] = useState<Profile | null>(null);
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/support/business-profile?scope=${encodeURIComponent(scope)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j.error) return toast.error(j.error);
        setForm(j.profile);
        setOwn(j.own);
      });
    return () => {
      cancelled = true;
    };
  }, [scope]);

  if (!form) return <p className="text-slate-400">Loading…</p>;

  async function save() {
    setBusy(true);
    const res = await fetch("/api/support/business-profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, ...form }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error || "Could not save");
    setForm(json.profile);
    setOwn(true);
    toast.success(AI_TEXT.saved);
  }

  async function removeOverride() {
    const res = await fetch(`/api/support/business-profile?scope=${encodeURIComponent(scope)}`, { method: "DELETE" });
    if (res.ok) setScope("org");
  }

  return (
    <div className="space-y-5">
      <AiScopePicker value={scope} onChange={setScope} accounts={accounts} />
      {scope !== "org" && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          {own ? AI_TEXT.ownOverride : AI_TEXT.inherits}
          {own && <button type="button" onClick={() => void removeOverride()} className="font-semibold text-[var(--accent-700)] underline">{AI_TEXT.removeOverride}</button>}
        </p>
      )}
      <p className="text-xs text-slate-500">{T.intro}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {T.fields.map(([key, label, kind]) => (
          <label key={key} className={kind === "textarea" ? "md:col-span-2" : ""}>
            <span className="font-semibold">{label}</span>
            {kind === "textarea" ? (
              <textarea rows={key === "faq" || key === "customInstructions" ? 5 : 2} value={String(form[key] ?? "")} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={field} />
            ) : (
              <input value={String(form[key] ?? "")} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={field} />
            )}
          </label>
        ))}
        <label>
          <span className="font-semibold">{T.chargeInside}</span>
          <input inputMode="decimal" value={String(form.deliveryChargeInside ?? "")} onChange={(e) => setForm({ ...form, deliveryChargeInside: e.target.value })} className={field} />
        </label>
        <label>
          <span className="font-semibold">{T.chargeOutside}</span>
          <input inputMode="decimal" value={String(form.deliveryChargeOutside ?? "")} onChange={(e) => setForm({ ...form, deliveryChargeOutside: e.target.value })} className={field} />
        </label>
        <label className="flex items-center gap-2 md:col-span-2">
          <input type="checkbox" checked={Boolean(form.useEmoji)} onChange={(e) => setForm({ ...form, useEmoji: e.target.checked })} /> {T.useEmoji}
        </label>
      </div>
      <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? "Saving…" : AI_TEXT.save}
      </button>
    </div>
  );
}
