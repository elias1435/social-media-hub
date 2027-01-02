"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { changesFor, MODULE_KEYS, MODULES, type ModuleKey } from "@/lib/modules/registry";

type Company = { id: string; name: string; active: ModuleKey[] };
const names = (keys: ModuleKey[]) => keys.map((k) => MODULES[k].name).join(", ");

export default function ModulesClient({ companies: initial, ownId }: { companies: Company[]; ownId: string }) {
  const router = useRouter();
  const [companies, setCompanies] = useState(initial);
  const [companyId, setCompanyId] = useState(initial.some((c) => c.id === ownId) ? ownId : initial[0]?.id ?? "");
  const [busy, setBusy] = useState<ModuleKey | null>(null);
  const company = companies.find((c) => c.id === companyId);
  if (!company) return null;

  async function change(key: ModuleKey, enabled: boolean) {
    if (!company || busy) return;
    const others = changesFor(company.active, key, enabled).filter((k) => k !== key);
    if (!enabled) {
      const lines = [`Switch off ${MODULES[key].name} for ${company.name}?`];
      if (others.length) lines.push(`These need it and will be switched off too: ${names(others)}.`);
      for (const k of [key, ...others]) if (MODULES[k].offNote) lines.push(MODULES[k].offNote!);
      lines.push("No data is deleted. You can switch it on again at any time.");
      if (!window.confirm(lines.join("\n\n"))) return;
    } else {
      const notes = [key, ...others].flatMap((k) => MODULES[k].onNote ?? []);
      const also = others.length ? [`These are needed and will be switched on too: ${names(others)}.`] : [];
      if (notes.length && !window.confirm([`Switch on ${MODULES[key].name} for ${company.name}?`, ...also, ...notes].join("\n\n"))) return;
    }
    setBusy(key);
    try {
      const res = await fetch("/api/admin/modules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId: company.id, module: key, enabled }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not change the module");
      setCompanies((list) => list.map((c) => (c.id === company.id ? { ...c, active: json.active } : c)));
      const also = (json.changed as ModuleKey[]).filter((k) => k !== key);
      toast.success(`${MODULES[key].name} is ${enabled ? "on" : "off"}` + (also.length ? `. Also switched ${enabled ? "on" : "off"}: ${names(also)}` : ""));
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change the module");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-4xl space-y-4">
      {companies.length > 1 && (
        <label className="block text-sm font-semibold">
          Company
          <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className="mt-1 block w-full max-w-sm rounded-xl border border-slate-200 bg-white px-3 py-2 font-normal">
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {MODULE_KEYS.map((key) => {
          const m = MODULES[key];
          const on = company.active.includes(key);
          return (
            <li key={key} className="flex items-center gap-4 p-4 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{m.name}</p>
                <p className="mt-0.5 text-sm text-slate-600">{m.description}</p>
                {m.requires.length > 0 && <p className="mt-1 text-xs text-slate-500">Needs: {names(m.requires)}</p>}
              </div>
              {m.available ? (
                <button type="button" role="switch" aria-checked={on} aria-label={m.name} disabled={busy !== null} onClick={() => void change(key, !on)} className={`relative h-7 w-12 shrink-0 rounded-full disabled:opacity-60 ${on ? "bg-[var(--accent-600)]" : "bg-slate-300"}`}>
                  <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? "left-6" : "left-1"}`} />
                </button>
              ) : (
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">Not ready yet</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
