"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { ACCENTS, type AccentKey, type Appearance } from "@/lib/appearance-presets";

export default function AppearanceForm({ initial }: { initial: Appearance }) {
  const router = useRouter();
  const [value, setValue] = useState<Appearance>(initial);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const res = await fetch("/api/admin/appearance", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error || "Could not save");
    toast.success("Appearance saved");
    router.refresh();
  }
  return (
    <section className="max-w-3xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h2 className="font-bold">Accent colour</h2>
        <p className="mt-1 text-xs text-slate-500">Used for active navigation, buttons and highlights across the app.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          {(Object.keys(ACCENTS) as AccentKey[]).map((key) => (
            <button key={key} type="button" aria-pressed={value.accent === key} onClick={() => setValue({ ...value, accent: key })} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${value.accent === key ? "border-slate-900" : "border-slate-200"}`}>
              <span className="flex h-6 w-6 items-center justify-center rounded-full text-white" style={{ background: ACCENTS[key].c600 }}>{value.accent === key && <Check size={14} />}</span>
              {ACCENTS[key].label}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="font-bold">Sidebar default</span>
        <select value={value.sidebarDefault} onChange={(e) => setValue({ ...value, sidebarDefault: e.target.value as Appearance["sidebarDefault"] })} className="mt-2 block rounded-lg border border-slate-200 p-2 text-sm">
          <option value="expanded">Expanded (icons + labels)</option>
          <option value="collapsed">Collapsed (icons only)</option>
        </select>
      </label>
      <label className="block">
        <span className="font-bold">Default language for Support pages</span>
        <select value={value.defaultLocale} onChange={(e) => setValue({ ...value, defaultLocale: e.target.value as Appearance["defaultLocale"] })} className="mt-2 block rounded-lg border border-slate-200 p-2 text-sm">
          <option value="en">English</option>
          <option value="bn">বাংলা</option>
        </select>
      </label>
      <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? "Saving…" : "Save appearance"}
      </button>
    </section>
  );
}
