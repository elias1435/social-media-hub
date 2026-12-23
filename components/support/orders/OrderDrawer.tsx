"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { MessageCircle, Phone, X } from "lucide-react";
import ChannelIcon from "@/components/support/inbox/ChannelIcon";
import { ORDER_EVENT_LABEL, ORDER_STATUS_LABEL, ORDER_TEXT as T, TICKET_STATUS_LABEL } from "@/lib/support/order-strings";
import { StatusBadge, ORDER_STATUS_LIST } from "./StatusBadge";
import { taka, type Order, type Ticket } from "./types";

type Event = { id: string; actor: string; action: string; details: Record<string, unknown> | null; createdAt: string };

/** Order details: items, totals (read-only, computed on the server), status, customer details, timeline. */
export default function OrderDrawer({ orderId, onClose, onChanged }: { orderId: string; onClose: () => void; onChanged: (o: Order) => void }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [form, setForm] = useState({ customerName: "", phone: "", address: "", note: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/support/orders/${orderId}`, { cache: "no-store" });
    if (!res.ok) return;
    const j = await res.json();
    setOrder(j.order);
    setEvents(j.events);
    setTickets(j.tickets);
    setForm({ customerName: j.order.customerName ?? "", phone: j.order.phone ?? "", address: j.order.address ?? "", note: j.order.note ?? "" });
  }, [orderId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function patch(data: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/support/orders/${orderId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Could not save");
      toast.success(T.saved);
      onChanged(j.order);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm";
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30" role="dialog" aria-modal="true" aria-label={order?.ref ?? T.ref} onClick={onClose}>
      <aside className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-sm font-bold text-slate-900">{order?.ref ?? "…"}</p>
            {order && <p className="mt-1 text-xs text-slate-500">{new Date(order.createdAt).toLocaleString()} · {order.createdBy === "AI" ? T.createdByAi : T.createdByStaff}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={T.close} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {order && (
          <div className="mt-4 space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={order.status} />
              {order.channel && <ChannelIcon channel={order.channel} size={16} />}
              {order.conversationId && (
                <Link href={`/support/inbox?c=${order.conversationId}`} className="ml-auto flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"><MessageCircle size={13} /> {T.openChat}</Link>
              )}
              {order.phone && <a href={`tel:${order.phone}`} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"><Phone size={13} /> {order.phone}</a>}
            </div>

            <label className="block text-xs font-medium text-slate-600">
              {T.status}
              <select disabled={busy} value={order.status} onChange={(e) => void patch({ status: e.target.value })} className={input}>
                {ORDER_STATUS_LIST.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
              </select>
            </label>

            <section>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{T.items}</h4>
              <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100">
                {order.items.length === 0 && <li className="p-3 text-xs text-slate-500">—</li>}
                {order.items.map((i) => (
                  <li key={i.id} className="flex justify-between gap-3 p-3"><span>{i.name} × {i.quantity}</span><span className="font-medium">{taka(i.lineTotal)}</span></li>
                ))}
              </ul>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between text-slate-600"><dt>{T.subtotal}</dt><dd>{taka(order.subtotal)}</dd></div>
                <div className="flex justify-between text-slate-600"><dt>{T.delivery}{order.deliveryZone ? ` (${order.deliveryZone === "INSIDE" ? T.zoneInside : T.zoneOutside})` : ""}</dt><dd>{taka(order.deliveryCharge)}</dd></div>
                <div className="flex justify-between font-bold text-slate-900"><dt>{T.total}</dt><dd>{taka(order.total)}</dd></div>
              </dl>
            </section>

            <section className="space-y-2">
              <label className="block text-xs font-medium text-slate-600">{T.customer}<input value={form.customerName} maxLength={120} onChange={(e) => setForm({ ...form, customerName: e.target.value })} className={input} /></label>
              <label className="block text-xs font-medium text-slate-600">{T.phone}<input value={form.phone} maxLength={20} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} className={input} /></label>
              <label className="block text-xs font-medium text-slate-600">{T.address}<textarea rows={2} value={form.address} maxLength={1000} onChange={(e) => setForm({ ...form, address: e.target.value })} className={input} /></label>
              {Object.entries(order.fields).map(([k, v]) => (
                <p key={k} className="text-xs text-slate-600"><span className="font-semibold">{k}:</span> {v}</p>
              ))}
              <label className="block text-xs font-medium text-slate-600">{T.note}<textarea rows={2} value={form.note} maxLength={2000} onChange={(e) => setForm({ ...form, note: e.target.value })} className={input} /></label>
              <button type="button" disabled={busy} onClick={() => void patch(form)} className="rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{T.save}</button>
            </section>

            {tickets.length > 0 && (
              <section>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{T.ticketsOnOrder}</h4>
                <ul className="mt-2 space-y-1.5">
                  {tickets.map((t) => <li key={t.id} className="rounded-lg bg-slate-50 p-2 text-xs"><span className="font-semibold">{t.title}</span> · {TICKET_STATUS_LABEL[t.status]}</li>)}
                </ul>
              </section>
            )}

            <section>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{T.timeline}</h4>
              <ol className="mt-2 space-y-2 border-l-2 border-slate-100 pl-3">
                {events.map((e) => (
                  <li key={e.id} className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">{ORDER_EVENT_LABEL[e.action] ?? e.action}</span>
                    {e.action === "STATUS_CHANGED" && e.details ? ` · ${ORDER_STATUS_LABEL[String(e.details.from)] ?? e.details.from} → ${ORDER_STATUS_LABEL[String(e.details.to)] ?? e.details.to}` : ""}
                    <span className="block text-[11px] text-slate-400">{e.actor} · {new Date(e.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
