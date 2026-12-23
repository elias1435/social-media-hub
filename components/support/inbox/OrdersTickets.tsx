"use client";
import { useCallback, useEffect, useState } from "react";
import { ShoppingBag, Ticket as TicketIcon } from "lucide-react";
import { ORDER_TEXT as T, TICKET_REASON_LABEL, TICKET_STATUS_LABEL } from "@/lib/support/order-strings";
import OrderDrawer from "@/components/support/orders/OrderDrawer";
import { StatusBadge, UrgencyBadge } from "@/components/support/orders/StatusBadge";
import { taka, type Order, type Ticket } from "@/components/support/orders/types";
import { usePolling } from "../usePolling";
import ChannelIcon from "./ChannelIcon";
import { timeAgo } from "./types";

function Empty({ icon: Icon, title, hint }: { icon: typeof ShoppingBag; title: string; hint: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <Icon size={40} strokeWidth={1.5} className="text-slate-400" />
      <p className="mt-3 font-semibold text-slate-800">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

const NO_ACCESS = "Your role does not include orders and tickets (support.leads.manage).";

/** Inbox "Orders" tab: latest orders and leads; a click opens the chat (or the order when it has no chat). */
export function InboxOrderList({ selectedConversationId, onSelect }: { selectedConversationId: string; onSelect: (conversationId: string) => void }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [filter, setFilter] = useState<"orders" | "LEAD">("orders");
  const [openId, setOpenId] = useState("");
  const load = useCallback(async () => {
    const res = await fetch("/api/support/orders?range=30d&status=" + filter, { cache: "no-store" });
    if (res.status === 403) {
      setDenied(true);
      return true;
    }
    if (!res.ok) return false;
    setOrders((await res.json()).orders);
    return true;
  }, [filter]);
  usePolling(load, 15000, !denied);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  if (denied) return <Empty icon={ShoppingBag} title={T.orders} hint={NO_ACCESS} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-1.5 px-3 pt-3">
        {(["orders", "LEAD"] as const).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-xs font-semibold ${filter === f ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{f === "orders" ? T.orders : T.leads}</button>
        ))}
        <a href="/support/leads" className="ml-auto self-center text-xs font-semibold text-[var(--accent-600)]">{T.leadsTitle} →</a>
      </div>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {orders && orders.length === 0 ? (
          <Empty icon={ShoppingBag} title={T.noOrders} hint={T.noOrdersHint} />
        ) : (
          (orders ?? []).map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => (o.conversationId ? onSelect(o.conversationId) : setOpenId(o.id))}
              className={`flex w-full items-start gap-3 border-l-4 px-3 py-3 text-left ${o.conversationId && o.conversationId === selectedConversationId ? "border-[var(--accent-600)] bg-[var(--accent-50)]" : "border-transparent hover:bg-slate-50"}`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100">{o.channel ? <ChannelIcon channel={o.channel} size={18} /> : <ShoppingBag size={17} className="text-slate-500" />}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{o.customerName || o.phone || o.ref}</span>
                  <span className="shrink-0 text-[11px] text-slate-400">{timeAgo(o.createdAt)}</span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">{o.ref} · {o.items.map((i) => `${i.name} × ${i.quantity}`).join(", ") || "—"}</span>
                <span className="mt-1 flex items-center gap-2"><StatusBadge status={o.status} />{o.total > 0 && <span className="text-xs font-semibold text-slate-700">{taka(o.total)}</span>}</span>
              </span>
            </button>
          ))
        )}
      </div>
      {openId && <OrderDrawer key={openId} orderId={openId} onClose={() => setOpenId("")} onChanged={() => void load()} />}
    </div>
  );
}

/** Inbox "Tickets" tab: open tickets, most urgent first; a click opens the chat. */
export function InboxTicketList({ selectedConversationId, onSelect, onCount }: { selectedConversationId: string; onSelect: (conversationId: string) => void; onCount?: (n: number) => void }) {
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch("/api/support/tickets?status=" + (showClosed ? "all" : "open"), { cache: "no-store" });
    if (res.status === 403) {
      setDenied(true);
      return true;
    }
    if (!res.ok) return false;
    const j = await res.json();
    setTickets(j.tickets);
    onCount?.(j.openCount);
    return true;
  }, [showClosed, onCount]);
  usePolling(load, 15000, !denied);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  if (denied) return <Empty icon={TicketIcon} title={T.tickets} hint={NO_ACCESS} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <label className="flex items-center gap-2 px-3 pt-3 text-xs text-slate-600">
        <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> {T.showClosed}
      </label>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {tickets && tickets.length === 0 ? (
          <Empty icon={TicketIcon} title={T.noTickets} hint={T.noTicketsHint} />
        ) : (
          (tickets ?? []).map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={!t.conversationId}
              onClick={() => t.conversationId && onSelect(t.conversationId)}
              className={`flex w-full items-start gap-3 border-l-4 px-3 py-3 text-left ${t.conversationId && t.conversationId === selectedConversationId ? "border-[var(--accent-600)] bg-[var(--accent-50)]" : "border-transparent hover:bg-slate-50"}`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100">{t.channel ? <ChannelIcon channel={t.channel} size={18} /> : <TicketIcon size={17} className="text-slate-500" />}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{t.title}</span>
                  <span className="shrink-0 text-[11px] text-slate-400">{timeAgo(t.createdAt)}</span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">{t.customer ?? "—"} · {TICKET_REASON_LABEL[t.reason] ?? t.reason}{t.orderRef ? " · " + t.orderRef : ""}</span>
                <span className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                  <UrgencyBadge urgency={t.urgency} />
                  <span>{TICKET_STATUS_LABEL[t.status]}</span>
                  <span className="truncate">· {t.assignedTo?.name ?? T.unassigned}</span>
                </span>
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
