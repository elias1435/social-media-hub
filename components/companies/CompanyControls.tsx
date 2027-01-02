"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export default function CompanyControls({ id, name: saved, status, canSuspend }: { id: string; name: string; status: "ACTIVE" | "SUSPENDED"; canSuspend: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(saved);
  const [busy, setBusy] = useState(false);
  const active = status === "ACTIVE";

  async function change(data: { name?: string; status?: string }, message: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/companies/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not save");
      toast.success(message);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }
  function rename(e: FormEvent) {
    e.preventDefault();
    void change({ name }, "Name saved");
  }
  function toggleStatus() {
    if (active && !window.confirm(`Suspend ${saved}?\n\nIts people can no longer use the hub, and nothing is sent or published for it: no AI replies, follow-ups or scheduled Instagram photos. Posts already scheduled at Facebook are still published by Facebook.\n\nNo data is deleted, and new customer messages are still saved.`)) return;
    void change({ status: active ? "SUSPENDED" : "ACTIVE" }, active ? "Company suspended" : "Company is active again");
  }

  return (
    <div className="flex flex-wrap items-end gap-4 rounded-2xl border border-slate-200 bg-white p-5">
      <form onSubmit={rename} className="flex min-w-0 flex-1 items-end gap-2">
        <label className="min-w-0 max-w-md flex-1 text-sm font-semibold">
          Company name
          <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-normal" />
        </label>
        <button disabled={busy || name.trim() === saved} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save</button>
      </form>
      {(canSuspend || !active) && (
        <button type="button" disabled={busy} onClick={toggleStatus} className={`rounded-xl border px-4 py-2 text-sm font-semibold disabled:opacity-50 ${active ? "border-red-200 text-red-700" : "border-green-200 text-green-700"}`}>
          {active ? "Suspend company" : "Make active again"}
        </button>
      )}
    </div>
  );
}
