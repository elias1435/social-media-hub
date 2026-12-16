"use client";

import { useCallback, useEffect, useState } from "react";
import StatusBadge from "@/components/ui/StatusBadge";

type Account = { id: string; name: string; phone: string };
type Template = {
  id: string;
  name: string;
  status: string;
  category: string;
  language: string;
  components?: Array<{ type: string; text?: string }>;
};

const tone = (s: string) => (s === "APPROVED" ? "green" : s === "REJECTED" ? "red" : s === "PENDING" ? "amber" : "slate") as
  | "green"
  | "red"
  | "amber"
  | "slate";

export default function TemplatesClient({ accounts, canManage }: { accounts: Account[]; canManage: boolean }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ name: "", language: "en_US", category: "UTILITY", bodyText: "", examples: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    setError("");
    const res = await fetch("/api/whatsapp/templates?accountId=" + encodeURIComponent(accountId), { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(json.error ?? "Could not load templates");
      return;
    }
    setTemplates(json.templates ?? []);
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  const placeholders = (form.bodyText.match(/\{\{\d+\}\}/g) ?? []).length;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const examples = form.examples.split(",").map((x) => x.trim()).filter(Boolean);
    const res = await fetch("/api/whatsapp/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId, ...form, examples }),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(json.error ?? "Could not create template");
      return;
    }
    setNotice("Template submitted to Meta. Status: " + (json.status ?? "PENDING"));
    setForm({ ...form, name: "", bodyText: "", examples: "" });
    void load();
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 p-4">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold text-slate-500">WhatsApp number</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}{a.phone ? " (" + a.phone + ")" : ""}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => void load()} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
        {error && <div role="alert" className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</div>}
        {notice && <div className="m-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Language</th>
              <th className="px-4 py-3">Body</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {templates.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-slate-500">{loading ? "Loading..." : "No templates yet."}</td>
              </tr>
            )}
            {templates.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-3 font-medium">{t.name}</td>
                <td className="px-4 py-3">{t.category}</td>
                <td className="px-4 py-3">{t.language}</td>
                <td className="max-w-sm px-4 py-3 text-slate-600">{t.components?.find((c) => c.type === "BODY")?.text ?? "-"}</td>
                <td className="px-4 py-3"><StatusBadge tone={tone(t.status)}>{t.status}</StatusBadge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {canManage && (
        <form onSubmit={create} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="font-semibold text-slate-900">Create template</h3>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-slate-500">Name (lowercase, underscores)</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2" placeholder="order_ready" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-slate-500">Language</span>
              <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                <option value="en_US">English (US)</option>
                <option value="en">English</option>
                <option value="bn">Bengali</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-slate-500">Category</span>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2">
                <option value="UTILITY">Utility</option>
                <option value="MARKETING">Marketing</option>
              </select>
            </label>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-slate-500">Body text (use {"{{1}}"}, {"{{2}}"} for variables)</span>
            <textarea required rows={4} value={form.bodyText} onChange={(e) => setForm({ ...form, bodyText: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2" placeholder={"Hello {{1}}, your order {{2}} is ready for pickup."} />
          </label>
          {placeholders > 0 && (
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-slate-500">Example values, comma separated ({placeholders} needed)</span>
              <input required value={form.examples} onChange={(e) => setForm({ ...form, examples: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2" placeholder="Rahim, AI-1023" />
            </label>
          )}
          <button type="submit" disabled={saving} className="w-full rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {saving ? "Submitting..." : "Submit to Meta for review"}
          </button>
        </form>
      )}
    </div>
  );
}
