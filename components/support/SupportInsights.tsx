"use client";
import { useState } from "react";
import { Bot, ShoppingBag, Users, Wallet } from "lucide-react";
import type { SupportAnalytics } from "@/lib/support/analytics";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const taka = (n: number) => "৳" + Math.round(n).toLocaleString("en-US");
const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

function Tile({ icon: Icon, label, value, hint }: { icon: typeof Bot; label: string; value: string; hint?: string }) {
  return (
    <div className={card}>
      <Icon size={20} className="text-[var(--accent-600)]" />
      <p className="mt-3 text-2xl font-bold text-slate-900">{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

/** Messages in per day, last 30 days: one series, so no legend; hover shows the day's numbers. */
function DailyBars({ days }: { days: SupportAnalytics["days"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.in));
  const fmt = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const shown = hover == null ? null : days[hover];
  return (
    <section className={card}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-bold text-slate-900">Customer messages per day</h2>
        <p className="text-xs text-slate-500" aria-live="polite">{shown ? `${fmt(shown.day)}: ${shown.in} in · ${shown.out} replies` : "Last 30 days"}</p>
      </div>
      <div className="mt-4 flex h-40 items-end gap-[2px] border-b border-slate-200" role="img" aria-label={`Customer messages per day for the last 30 days, highest ${max}`}>
        {days.map((d, i) => (
          <div key={d.day} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${fmt(d.day)}: ${d.in} messages in, ${d.out} replies`}>
            <div className={`w-full rounded-t-[4px] ${hover === i ? "bg-[var(--accent-700)]" : "bg-[var(--accent-600)]"}`} style={{ height: d.in ? `${Math.max(3, (d.in / max) * 100)}%` : "0%" }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>{fmt(days[0].day)}</span><span>{fmt(days[days.length - 1].day)}</span></div>
      <details className="mt-2 text-xs text-slate-500">
        <summary className="cursor-pointer">Show as table</summary>
        <table className="mt-2 w-full text-left"><thead><tr><th>Day</th><th>In</th><th>Replies</th></tr></thead><tbody>{days.map((d) => <tr key={d.day}><td>{fmt(d.day)}</td><td>{d.in}</td><td>{d.out}</td></tr>)}</tbody></table>
      </details>
    </section>
  );
}

/** Busiest hours (customer messages, last 90 days): one hue, light to dark. */
function HourHeatmap({ heatmap }: { heatmap: number[][] }) {
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  const max = Math.max(1, ...heatmap.flat());
  const shade = (n: number) => (n === 0 ? 0 : 0.15 + 0.85 * (n / max));
  return (
    <section className={card}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-bold text-slate-900">Busiest hours</h2>
        <p className="text-xs text-slate-500" aria-live="polite">{hover ? `${DAYS[hover.d]} ${String(hover.h).padStart(2, "0")}:00: ${heatmap[hover.d][hover.h]} messages` : "Customer messages, last 90 days"}</p>
      </div>
      <div className="mt-4 overflow-x-auto">
        <div className="grid min-w-[520px] gap-[2px]" style={{ gridTemplateColumns: "32px repeat(24, minmax(0, 1fr))" }}>
          <span />
          {Array.from({ length: 24 }, (_, h) => <span key={h} className="text-center text-[9px] text-slate-400">{h % 3 === 0 ? h : ""}</span>)}
          {heatmap.map((row, d) => (
            <div key={d} className="contents">
              <span className="text-[10px] leading-5 text-slate-500">{DAYS[d]}</span>
              {row.map((n, h) => (
                <span
                  key={h}
                  tabIndex={0}
                  aria-label={`${DAYS[d]} ${h}:00, ${n} messages`}
                  onMouseEnter={() => setHover({ d, h })}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover({ d, h })}
                  onBlur={() => setHover(null)}
                  className={`h-5 rounded-[3px] ${hover?.d === d && hover?.h === h ? "ring-2 ring-slate-700" : ""}`}
                  style={{ background: n ? `color-mix(in srgb, var(--accent-600) ${Math.round(shade(n) * 100)}%, white)` : "#f1f5f9" }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 flex items-center gap-2 text-[10px] text-slate-400">Fewer <span className="h-2.5 w-16 rounded" style={{ background: "linear-gradient(90deg, color-mix(in srgb, var(--accent-600) 15%, white), var(--accent-600))" }} /> More</p>
    </section>
  );
}

export default function SupportInsights({ data, showTeam }: { data: SupportAnalytics; showTeam: boolean }) {
  return (
    <div className="mt-5 space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon={ShoppingBag} label="Orders today" value={String(data.today.orders)} />
        <Tile icon={Wallet} label="Sales today" value={taka(data.today.sales)} />
        <Tile icon={Users} label="Customers who wrote today" value={String(data.today.customers)} />
        <Tile icon={Bot} label="Answered by AI (7 days)" value={data.week.automationPct == null ? "—" : data.week.automationPct + "%"} hint={`${data.week.inbound} messages in · ${data.week.aiReplies} AI · ${data.week.staffReplies} team replies`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <DailyBars days={data.days} />
        <HourHeatmap heatmap={data.heatmap} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <section className={card}>
          <h2 className="font-bold text-slate-900">Top products this month</h2>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {data.topProducts.length === 0 && <li className="py-2 text-slate-500">No orders yet this month.</li>}
            {data.topProducts.map((p) => <li key={p.name} className="flex justify-between gap-3 py-2"><span className="truncate">{p.name} <span className="text-xs text-slate-400">× {p.quantity}</span></span><span className="font-semibold">{taka(p.sales)}</span></li>)}
          </ul>
        </section>
        <section className={card}>
          <h2 className="font-bold text-slate-900">Top customers this month</h2>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {data.topCustomers.length === 0 && <li className="py-2 text-slate-500">No orders yet this month.</li>}
            {data.topCustomers.map((c) => <li key={c.phone} className="flex justify-between gap-3 py-2"><span className="truncate">{c.name ?? c.phone} <span className="text-xs text-slate-400">{c.orders} orders</span></span><span className="font-semibold">{taka(c.total)}</span></li>)}
          </ul>
        </section>
        <section className={card}>
          <h2 className="font-bold text-slate-900">AI usage this month</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">AI calls</dt><dd className="font-semibold">{data.ai.calls.toLocaleString("en-US")}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Estimated cost</dt><dd className="font-semibold">${data.ai.costUsd.toFixed(2)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Tokens</dt><dd className="font-semibold">{data.ai.tokens.toLocaleString("en-US")}</dd></div>
            {showTeam && <div className="flex justify-between"><dt className="text-slate-500">AI average reply time</dt><dd className="font-semibold">{data.ai.avgResponseMin == null ? "—" : data.ai.avgResponseMin + " min"}</dd></div>}
          </dl>
        </section>
      </div>
      {showTeam && (
        <section className={card}>
          <h2 className="font-bold text-slate-900">Team performance (30 days)</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2">Team member</th><th className="py-2 text-right">Replies</th><th className="py-2 text-right">Average reply time</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.team.length === 0 && <tr><td colSpan={3} className="py-3 text-slate-500">No team replies from the inbox in the last 30 days.</td></tr>}
                {data.team.map((m) => <tr key={m.userId}><td className="py-2">{m.name}</td><td className="py-2 text-right font-semibold">{m.replies}</td><td className="py-2 text-right">{m.avgResponseMin == null ? "—" : m.avgResponseMin + " min"}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">Reply time = from the customer&apos;s first unanswered message to the next reply. Replies sent from the phone app are not counted per person.</p>
        </section>
      )}
    </div>
  );
}
