"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { ORDER_TEXT as T } from "@/lib/support/order-strings";

type Field = { key: string; question: string; type: "text" | "number" | "phone"; required: boolean };

export default function LeadFieldsTab() {
  const [fields, setFields] = useState<Field[] | null>(null);
  const [isDefault, setIsDefault] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch("/api/support/lead-fields", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        setFields(j.fields);
        setIsDefault(j.isDefault);
      });
  }, []);

  function update(i: number, patch: Partial<Field>) {
    setFields((fs) => (fs ?? []).map((f, j) => (j === i ? { ...f, ...patch } : f)));
  }
  function move(i: number, d: -1 | 1) {
    setFields((fs) => {
      const list = [...(fs ?? [])];
      const j = i + d;
      if (j < 0 || j >= list.length) return list;
      [list[i], list[j]] = [list[j], list[i]];
      return list;
    });
  }

  async function save() {
    setBusy(true);
    const res = await fetch("/api/support/lead-fields", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(j.error || "Could not save");
    setFields(j.fields);
    setIsDefault(false);
    toast.success(T.saved);
  }

  if (!fields) return <p className="text-sm text-slate-500">…</p>;
  const input = "rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm";
  return (
    <div className="max-w-3xl space-y-4 text-sm">
      <p className="text-slate-600">{T.leadFieldsHelp}</p>
      {isDefault && <p className="rounded-lg bg-[var(--accent-50)] px-3 py-2 text-xs text-slate-700">{T.leadFieldsDefault}</p>}
      <div className="space-y-2">
        {fields.map((f, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-slate-100 p-3 sm:grid-cols-[130px_1fr_110px_auto]">
            <input value={f.key} aria-label={T.key} maxLength={40} onChange={(e) => update(i, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} className={input + " font-mono"} />
            <input value={f.question} aria-label={T.question} maxLength={300} onChange={(e) => update(i, { question: e.target.value })} className={input} />
            <select value={f.type} aria-label={T.type} onChange={(e) => update(i, { type: e.target.value as Field["type"] })} className={input}>
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="phone">Phone (BD)</option>
            </select>
            <div className="flex items-center gap-1">
              <label className="mr-1 flex items-center gap-1 text-xs"><input type="checkbox" checked={f.required} onChange={(e) => update(i, { required: e.target.checked })} /> {T.required}</label>
              <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><ArrowUp size={14} /></button>
              <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="rounded p-1 text-slate-500 hover:bg-slate-100"><ArrowDown size={14} /></button>
              <button type="button" aria-label="Remove" onClick={() => setFields(fields.filter((_, j) => j !== i))} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={fields.length >= 15} onClick={() => setFields([...fields, { key: "", question: "", type: "text", required: false }])} className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50"><Plus size={14} /> {T.addField}</button>
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{T.save}</button>
      </div>
      <p className="text-xs text-slate-500">Keys <code>name</code>, <code>phone</code> and <code>address</code> fill the order&apos;s customer details.</p>
    </div>
  );
}
