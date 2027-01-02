"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import InvitationLink, { type InvitationResult } from "./InvitationLink";

type Invitation = { id: string; name: string; email: string; role: string; expired: boolean };
const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-normal";

export default function CompanyInvitations({ companyId, roles, invitations }: { companyId: string; roles: { id: string; name: string }[]; invitations: Invitation[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ email: string; result: InvitationResult } | null>(null);

  async function call(method: "POST" | "DELETE", data: object) {
    const res = await fetch(`/api/admin/companies/${companyId}/invitations`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Could not save");
    return json;
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }
  function invite(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const result = await call("POST", { name, email, roleId });
      setDone({ email: email.trim(), result });
      setName("");
      setEmail("");
      setRoleId("");
    });
  }

  return (
    <div className="space-y-4">
      {done && <InvitationLink email={done.email} result={done.result} />}
      {invitations.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {invitations.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{i.name}</p>
                <p className="truncate text-slate-600">{i.email} · {i.role} · {i.expired ? "invitation expired" : "invited, not joined yet"}</p>
              </div>
              <button type="button" disabled={busy} onClick={() => void run(async () => { await call("DELETE", { invitationId: i.id }); setDone(null); toast.success("Invitation cancelled"); })} className="shrink-0 font-semibold text-red-700 disabled:opacity-50">Cancel</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={invite} className="grid items-end gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-semibold">Full name<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={field} /></label>
        <label className="text-sm font-semibold">Email<input required type="email" maxLength={190} value={email} onChange={(e) => setEmail(e.target.value)} className={field} /></label>
        <label className="text-sm font-semibold">
          Role
          <select required value={roleId} onChange={(e) => setRoleId(e.target.value)} className={field}>
            <option value="">Choose role</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <button disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Invite person</button>
      </form>
    </div>
  );
}
