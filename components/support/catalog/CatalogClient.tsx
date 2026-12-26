"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { FileUp, ImageIcon, Pencil, Plus, Search, Trash2, Video, X } from "lucide-react";
import MediaField from "@/components/support/catalog/MediaField";

type Account = { id: string; name: string; channel: string };
type Item = {
  id: string;
  socialAccountId: string | null;
  name: string;
  price: number;
  oldPrice: number | null;
  details: string | null;
  images: string[];
  videos: string[];
  link: string | null;
  stockNote: string | null;
  active: boolean;
  sortOrder: number;
};
type Form = { id?: string; socialAccountId: string; name: string; price: string; oldPrice: string; details: string; images: string[]; videos: string[]; link: string; stockNote: string; active: boolean; sortOrder: string };

const empty: Form = { socialAccountId: "org", name: "", price: "", oldPrice: "", details: "", images: [], videos: [], link: "", stockNote: "", active: true, sortOrder: "0" };
const field = "mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm";
const money = (n: number) => "৳" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const SAMPLE = "name,price,old price,details,images,link,stock,active\nCotton saree,1450,1800,\"6 yards, free size. Delivery 2-3 days\",https://example.com/saree.jpg,,In stock,yes\n";

export default function CatalogClient({ accounts }: { accounts: Account[] }) {
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [account, setAccount] = useState("all");
  const [form, setForm] = useState<Form | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploads, setUploads] = useState(0);
  const setUploading = (busy: boolean) => setUploads((n) => n + (busy ? 1 : -1));

  const load = useCallback(async () => {
    const res = await fetch(`/api/support/catalog?q=${encodeURIComponent(q)}&account=${encodeURIComponent(account)}`, { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) return toast.error(json.error || "Could not load the catalog");
    setItems(json.items);
    setTotal(json.total);
  }, [q, account]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  const accountName = (id: string | null) => (id ? accounts.find((a) => a.id === id)?.name ?? "Page" : "All pages");

  async function save() {
    if (!form) return;
    const body = { ...form, socialAccountId: form.socialAccountId };
    const res = await fetch(form.id ? `/api/support/catalog/${form.id}` : "/api/support/catalog", { method: form.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(json.error || "Could not save");
    toast.success(form.id ? "Item updated" : "Item added");
    setForm(null);
    void load();
  }

  async function toggle(i: Item) {
    const res = await fetch(`/api/support/catalog/${i.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !i.active }) });
    if (!res.ok) return toast.error("Could not change");
    setItems((list) => list.map((x) => (x.id === i.id ? { ...x, active: !i.active } : x)));
  }

  async function remove(i: Item) {
    if (!window.confirm(`Delete "${i.name}"?`)) return;
    const res = await fetch(`/api/support/catalog/${i.id}`, { method: "DELETE" });
    if (!res.ok) return toast.error("Could not delete");
    setItems((list) => list.filter((x) => x.id !== i.id));
    setTotal((t) => t - 1);
  }

  const edit = (i: Item) =>
    setForm({
      id: i.id,
      socialAccountId: i.socialAccountId ?? "org",
      name: i.name,
      price: String(i.price),
      oldPrice: i.oldPrice == null ? "" : String(i.oldPrice),
      details: i.details ?? "",
      images: i.images,
      videos: i.videos,
      link: i.link ?? "",
      stockNote: i.stockNote ?? "",
      active: i.active,
      sortOrder: String(i.sortOrder),
    });

  return (
    <div className="space-y-4">
      {!loading && total === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          The catalog is empty. Until you add products or services, the AI cannot quote any price and will hand price questions to your team.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or details" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm" />
        </div>
        <select value={account} onChange={(e) => setAccount(e.target.value)} className="rounded-lg border border-slate-200 p-2 text-sm">
          <option value="all">All items</option>
          <option value="org">Shared by all pages</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <button type="button" onClick={() => setCsvOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"><FileUp size={15} /> Import CSV</button>
        <button type="button" onClick={() => setForm({ ...empty })} className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-600)] px-3 py-2 text-sm font-semibold text-white"><Plus size={15} /> Add item</button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">Item</th>
              <th className="p-3">Price</th>
              <th className="p-3">Page</th>
              <th className="p-3">AI may offer</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-b border-slate-50 last:border-0">
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    {i.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- owner-provided external URL
                      <img src={i.images[0]} alt="" className="h-10 w-10 rounded-lg object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><ImageIcon size={16} /></span>
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold">{i.name}{i.videos.length > 0 && <Video size={14} className="ml-1.5 inline text-slate-400" aria-label="Has a video" />}</p>
                      <p className="max-w-md truncate text-xs text-slate-500">{[i.stockNote, i.details].filter(Boolean).join(" · ")}</p>
                    </div>
                  </div>
                </td>
                <td className="p-3 whitespace-nowrap">
                  <span className="font-semibold">{money(i.price)}</span>
                  {i.oldPrice != null && <span className="ml-1 text-xs text-slate-400 line-through">{money(i.oldPrice)}</span>}
                </td>
                <td className="p-3 text-xs text-slate-500">{accountName(i.socialAccountId)}</td>
                <td className="p-3">
                  <button type="button" role="switch" aria-checked={i.active} onClick={() => void toggle(i)} className={`relative h-5 w-9 rounded-full ${i.active ? "bg-[var(--accent-600)]" : "bg-slate-300"}`}>
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${i.active ? "left-4" : "left-0.5"}`} />
                  </button>
                </td>
                <td className="p-3 text-right">
                  <button type="button" onClick={() => edit(i)} className="p-1.5 text-slate-500 hover:text-slate-900" aria-label="Edit"><Pencil size={15} /></button>
                  <button type="button" onClick={() => void remove(i)} className="p-1.5 text-slate-400 hover:text-red-600" aria-label="Delete"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
            {!items.length && !loading && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-slate-400">No items{q ? " match your search" : " yet"}.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <header className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{form.id ? "Edit item" : "Add item"}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <label className="sm:col-span-2"><span className="font-semibold">Name *</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} /></label>
              <label><span className="font-semibold">Price (৳) *</span><input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={field} /></label>
              <label><span className="font-semibold">Old price (৳)</span><input inputMode="decimal" value={form.oldPrice} onChange={(e) => setForm({ ...form, oldPrice: e.target.value })} className={field} /></label>
              <label className="sm:col-span-2"><span className="font-semibold">Details</span><textarea rows={4} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} placeholder="Packages, sizes, delivery time, coverage area, terms…" className={field} /></label>
              <div className="space-y-3 sm:col-span-2">
                <MediaField kind="image" label="Photos" hint="Up to 4. The first photo is the main one." max={4} value={form.images} onChange={(update) => setForm((f) => f && { ...f, images: update(f.images) })} onBusy={setUploading} />
                <MediaField kind="video" label="Videos" hint="Up to 2, MP4, 16 MB each. The AI sends a video when a customer asks for one." max={2} value={form.videos} onChange={(update) => setForm((f) => f && { ...f, videos: update(f.videos) })} onBusy={setUploading} />
              </div>
              <label><span className="font-semibold">Link</span><input value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://…" className={field} /></label>
              <label><span className="font-semibold">Stock note</span><input value={form.stockNote} onChange={(e) => setForm({ ...form, stockNote: e.target.value })} placeholder="In stock / Pre-order" className={field} /></label>
              <label>
                <span className="font-semibold">Page</span>
                <select value={form.socialAccountId} onChange={(e) => setForm({ ...form, socialAccountId: e.target.value })} className={field}>
                  <option value="org">All pages & numbers</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
              <label><span className="font-semibold">Sort order</span><input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} className={field} /></label>
              <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> AI may offer this</label>
            </div>
            <footer className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">Cancel</button>
              <button type="button" disabled={uploads > 0} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{uploads > 0 ? "Uploading…" : "Save"}</button>
            </footer>
          </div>
        </div>
      )}

      {csvOpen && <CsvImport accounts={accounts} onClose={() => setCsvOpen(false)} onDone={() => { setCsvOpen(false); void load(); }} />}
    </div>
  );
}

function CsvImport({ accounts, onClose, onDone }: { accounts: Account[]; onClose: () => void; onDone: () => void }) {
  const [csv, setCsv] = useState("");
  const [scope, setScope] = useState("org");
  const [report, setReport] = useState<{ valid: number; errors: { row: number; error: string }[]; unknownHeaders: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(dryRun: boolean) {
    setBusy(true);
    const res = await fetch("/api/support/catalog/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv, socialAccountId: scope, dryRun }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (json.errors || json.valid !== undefined) setReport({ valid: json.valid ?? 0, errors: json.errors ?? [], unknownHeaders: json.unknownHeaders ?? [] });
    if (!res.ok) return toast.error(json.error || "Fix the rows listed below");
    if (!dryRun) {
      toast.success(`Imported ${json.imported} items`);
      onDone();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-2xl space-y-3 rounded-2xl bg-white p-5 text-sm shadow-xl">
        <header className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Import CSV</h2>
          <button type="button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <p className="text-xs text-slate-500">First row = column names: <code>name, price, old price, details, images, link, stock, active, sort order</code>. Separate several image links with <code>|</code>. Rows are added (nothing is overwritten).</p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then((t) => { setCsv(t); setReport(null); }); }} className="text-xs" />
          <button type="button" onClick={() => { setCsv(SAMPLE); setReport(null); }} className="text-xs font-semibold text-[var(--accent-700)]">Use an example</button>
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="ml-auto rounded-lg border border-slate-200 p-1.5 text-xs">
            <option value="org">For all pages & numbers</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>Only {a.name}</option>)}
          </select>
        </div>
        <textarea rows={8} value={csv} onChange={(e) => { setCsv(e.target.value); setReport(null); }} className="w-full rounded-lg border border-slate-200 p-2 font-mono text-xs" placeholder={SAMPLE} />
        {report && (
          <div className="rounded-lg bg-slate-50 p-3 text-xs">
            <p><b>{report.valid}</b> valid rows{report.errors.length ? `, ${report.errors.length} with problems` : ""}.</p>
            {report.unknownHeaders.length > 0 && <p className="text-amber-700">Ignored columns: {report.unknownHeaders.join(", ")}</p>}
            {report.errors.map((e) => <p key={e.row} className="text-red-600">Row {e.row}: {e.error}</p>)}
          </div>
        )}
        <footer className="flex justify-end gap-2">
          <button type="button" disabled={!csv.trim() || busy} onClick={() => void send(true)} className="rounded-lg border border-slate-200 px-4 py-2 disabled:opacity-40">Check</button>
          <button type="button" disabled={!csv.trim() || busy || (report !== null && report.errors.length > 0)} onClick={() => void send(false)} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 font-semibold text-white disabled:opacity-40">Import</button>
        </footer>
      </div>
    </div>
  );
}
