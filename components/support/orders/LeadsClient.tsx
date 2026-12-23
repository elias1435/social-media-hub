"use client";
import { useCallback, useEffect, useState } from "react";
import { Download, Phone, Plus, Search } from "lucide-react";
import ChannelIcon from "@/components/support/inbox/ChannelIcon";
import { ORDER_STATUS_LABEL, ORDER_TEXT as T } from "@/lib/support/order-strings";
import OrderDrawer from "./OrderDrawer";
import OrderForm from "./OrderForm";
import { ORDER_STATUS_LIST, StatusBadge } from "./StatusBadge";
import { taka, type Order } from "./types";

const RANGES = ["all", "today", "yesterday", "3d", "7d", "30d", "custom"] as const;

export default function LeadsClient({ initialOrderId = "" }: { initialOrderId?: string }) {
  const [range, setRange] = useState<(typeof RANGES)[number]>("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ orders: Order[]; total: number; pageSize: number; counts: Record<string, number>; sales: { orders: number; amount: number } } | null>(null);
  const [openId, setOpenId] = useState(initialOrderId);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const params = useCallback(() => {
    const p = new URLSearchParams();
    if (range !== "all") p.set("range", range);
    if (range === "custom") {
      if (from) p.set("from", from);
      if (to) p.set("to", to);
    }
    if (status) p.set("status", status);
    if (debounced) p.set("q", debounced);
    return p;
  }, [range, from, to, status, debounced]);

  const load = useCallback(async () => {
    const p = params();
    p.set("page", String(page));
    const res = await fetch("/api/support/orders?" + p.toString(), { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }, [params, page]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const counts = data?.counts ?? {};
  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">{T.sales}</p><p className="mt-1 text-2xl font-bold text-slate-900">{taka(data?.sales.amount ?? 0)}</p></div>
        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">{T.orders}</p><p className="mt-1 text-2xl font-bold text-slate-900">{data?.sales.orders ?? 0}</p></div>
        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">{T.leads}</p><p className="mt-1 text-2xl font-bold text-slate-900">{counts.LEAD ?? 0}</p></div>
      </div>

      <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <select value={range} onChange={(e) => { setRange(e.target.value as typeof range); setPage(1); }} aria-label="Date range" className="rounded-lg border border-slate-200 px-2.5 py-2 text-sm">
            {RANGES.map((r) => <option key={r} value={r}>{T.ranges[r]}</option>)}
          </select>
          {range === "custom" && (
            <>
              <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="From" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
              <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="To" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
            </>
          )}
          <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2">
            <Search size={15} className="text-slate-400" />
            <input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder={T.search} aria-label={T.search} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          </label>
          <a href={"/api/support/orders/export?" + params().toString()} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"><Download size={15} /> {T.export}</a>
          <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-600)] px-3 py-2 text-sm font-semibold text-white"><Plus size={15} /> {T.addOrder}</button>
        </div>
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          <button type="button" aria-pressed={!status} onClick={() => { setStatus(""); setPage(1); }} className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${!status ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{T.all} · {allCount}</button>
          {ORDER_STATUS_LIST.map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => { setStatus(s); setPage(1); }} className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${status === s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{ORDER_STATUS_LABEL[s]} · {counts[s] ?? 0}</button>
          ))}
        </div>

        {data && data.orders.length === 0 ? (
          <div className="py-14 text-center"><p className="font-semibold text-slate-800">{T.noOrders}</p><p className="mt-1 text-xs text-slate-500">{T.noOrdersHint}</p></div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="py-2 pr-3">{T.ref}</th><th className="py-2 pr-3">{T.customer}</th><th className="py-2 pr-3">{T.items}</th><th className="py-2 pr-3 text-right">{T.total}</th><th className="py-2 pr-3">{T.status}</th><th className="py-2">{T.created}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.orders ?? []).map((o) => (
                  <tr key={o.id} onClick={() => setOpenId(o.id)} className="cursor-pointer hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono text-xs font-semibold">{o.ref}{o.createdBy === "AI" && <span className="ml-1.5 rounded bg-[var(--accent-50)] px-1 font-sans text-[10px] text-[var(--accent-600)]">AI</span>}</td>
                    <td className="py-2.5 pr-3">
                      <span className="flex items-center gap-1.5">{o.channel && <ChannelIcon channel={o.channel} size={14} />}<span className="font-medium">{o.customerName || "—"}</span></span>
                      {o.phone && <a href={`tel:${o.phone}`} onClick={(e) => e.stopPropagation()} className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 hover:text-[var(--accent-600)]"><Phone size={11} /> {o.phone}</a>}
                    </td>
                    <td className="max-w-[220px] truncate py-2.5 pr-3 text-xs text-slate-600">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(", ") || "—"}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold">{o.total ? taka(o.total) : "—"}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={o.status} /></td>
                    <td className="py-2.5 text-xs text-slate-500">{new Date(o.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="mt-3 flex items-center justify-end gap-2 text-sm">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">‹</button>
            <span>{page} / {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">›</button>
          </div>
        )}
      </div>

      {openId && <OrderDrawer key={openId} orderId={openId} onClose={() => setOpenId("")} onChanged={() => void load()} />}
      <OrderForm key={adding ? "open" : "closed"} open={adding} onClose={() => setAdding(false)} onSaved={() => void load()} />
    </div>
  );
}
