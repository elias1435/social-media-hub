"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Search, Sparkles } from "lucide-react";
import ChannelIcon from "@/components/support/inbox/ChannelIcon";
import type { Channel } from "@/components/support/inbox/types";
import { ORDER_TEXT as T } from "@/lib/support/order-strings";

type Summary = { id: string; conversationId: string; customer: string; channel: Channel; body: string; createdAt: string };
const RANGES = ["all", "today", "yesterday", "3d", "7d", "30d"] as const;

export default function SummariesClient() {
  const [range, setRange] = useState<(typeof RANGES)[number]>("7d");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Summary[] | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const params = useCallback(() => {
    const p = new URLSearchParams();
    if (range !== "all") p.set("range", range);
    if (debounced) p.set("q", debounced);
    return p;
  }, [range, debounced]);

  const load = useCallback(async () => {
    const p = params();
    p.set("page", String(page));
    const res = await fetch("/api/support/summaries?" + p.toString(), { cache: "no-store" });
    if (res.ok) setRows((await res.json()).summaries);
  }, [params, page]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  return (
    <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <select value={range} onChange={(e) => { setRange(e.target.value as typeof range); setPage(1); }} aria-label="Date range" className="rounded-lg border border-slate-200 px-2.5 py-2 text-sm">
          {RANGES.map((r) => <option key={r} value={r}>{T.ranges[r]}</option>)}
        </select>
        <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2">
          <Search size={15} className="text-slate-400" />
          <input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Search name, phone or text" aria-label="Search" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </label>
        <a href={"/api/support/summaries/export?" + params().toString()} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"><Download size={15} /> {T.export}</a>
      </div>
      {rows && rows.length === 0 ? (
        <div className="py-14 text-center text-sm text-slate-500"><Sparkles size={36} strokeWidth={1.5} className="mx-auto text-slate-400" /><p className="mt-2">{T.noSummary}</p></div>
      ) : (
        <ul className="mt-4 space-y-3">
          {(rows ?? []).map((s) => (
            <li key={s.id} className="rounded-xl border border-slate-100 p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <ChannelIcon channel={s.channel} size={15} />
                <span className="font-semibold text-slate-900">{s.customer}</span>
                <span className="text-xs text-slate-400">{new Date(s.createdAt).toLocaleString()}</span>
                <Link href={`/support/inbox?c=${s.conversationId}`} className="ml-auto text-xs font-semibold text-[var(--accent-600)]">{T.openChat}</Link>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{s.body}</p>
            </li>
          ))}
        </ul>
      )}
      {rows && (rows.length === 50 || page > 1) && (
        <div className="mt-3 flex justify-end gap-2 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">‹</button>
          <span>{page}</span>
          <button type="button" disabled={rows.length < 50} onClick={() => setPage(page + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">›</button>
        </div>
      )}
    </div>
  );
}
