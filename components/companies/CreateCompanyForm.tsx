"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import InvitationLink, { type InvitationResult } from "./InvitationLink";
import { changesFor, MODULE_KEYS, MODULES, type ModuleKey } from "@/lib/modules/registry";

const START: ModuleKey[] = ["facebook", "instagram", "whatsapp", "inbox", "orders"];
// Ad reports use one shared Meta account that only system administrators can see.
const CHOICES = MODULE_KEYS.filter((k) => MODULES[k].available && k !== "ads");
const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-normal";

export default function CreateCompanyForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [modules, setModules] = useState<ModuleKey[]>(START);
  const [managerName, setManagerName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ id: string; name: string; email: string; invitation: InvitationResult | null } | null>(null);

  const toggle = (key: ModuleKey) =>
    setModules((now) => {
      const on = !now.includes(key);
      const changed = changesFor(now, key, on);
      return on ? [...now, ...changed] : now.filter((k) => !changed.includes(k));
    });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const manager = managerName.trim() || email.trim() ? { name: managerName, email } : undefined;
      const res = await fetch("/api/admin/companies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, modules, manager }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not create the company");
      toast.success("Company created");
      setDone({ id: json.id, name: name.trim(), email: email.trim(), invitation: json.invitation });
      setOpen(false);
      setName("");
      setManagerName("");
      setEmail("");
      setModules(START);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the company");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {done && (
        <div className="space-y-3">
          <p className="text-sm">
            <span className="font-semibold">{done.name}</span> is ready. <Link href={`/settings/companies/${done.id}`} className="font-semibold text-blue-600">Open company</Link>
          </p>
          {done.invitation && <InvitationLink email={done.email} result={done.invitation} />}
        </div>
      )}
      {!open ? (
        <button type="button" onClick={() => { setOpen(true); setDone(null); }} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">New company</button>
      ) : (
        <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
          <label className="block max-w-md text-sm font-semibold">
            Company name
            <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={field} />
          </label>
          <fieldset>
            <legend className="text-sm font-semibold">Modules</legend>
            <p className="mt-1 text-sm text-slate-600">You can change these at any time. AI replies use your own AI provider account, so its cost is yours.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {CHOICES.map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={modules.includes(key)} onChange={() => toggle(key)} className="h-4 w-4" />
                  {MODULES[key].name}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-semibold">First manager (optional)</legend>
            <p className="mt-1 text-sm text-slate-600">They get full access to this company only, and choose their own password.</p>
            <div className="mt-2 grid max-w-2xl gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold">Full name<input maxLength={120} required={Boolean(email)} value={managerName} onChange={(e) => setManagerName(e.target.value)} className={field} /></label>
              <label className="text-sm font-semibold">Email<input type="email" maxLength={190} required={Boolean(managerName)} value={email} onChange={(e) => setEmail(e.target.value)} className={field} /></label>
            </div>
          </fieldset>
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Creating…" : "Create company"}</button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
