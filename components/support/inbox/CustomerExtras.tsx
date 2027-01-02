"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useModuleOn } from "@/components/layout/ModulesContext";
import { Plus, RefreshCw, ShoppingBag, Sparkles, Ticket as TicketIcon } from "lucide-react";
import { ORDER_TEXT as T, TICKET_REASON_LABEL, TICKET_STATUS_LABEL, TICKET_URGENCY_LABEL } from "@/lib/support/order-strings";
import OrderDrawer from "@/components/support/orders/OrderDrawer";
import OrderForm from "@/components/support/orders/OrderForm";
import { StatusBadge, UrgencyBadge } from "@/components/support/orders/StatusBadge";
import { taka, type Order, type Ticket } from "@/components/support/orders/types";

type Summary = { body: string; createdAt: string } | null;

/**
 * Customer panel additions (Phase 4): AI chat summary, this customer's orders and tickets.
 * Orders and tickets need support.leads.manage; without it those sections stay hidden.
 */
export default function CustomerExtras({
  conversationId,
  accountId,
  canReply,
  contact,
  assignees,
}: {
  conversationId: string;
  accountId: string;
  canReply: boolean;
  contact: { customerName: string | null; phone: string | null; address: string | null };
  assignees: Array<{ id: string; name: string }>;
}) {
  const [summary, setSummary] = useState<Summary>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const aiOn = useModuleOn("ai_care");
  const ordersOn = useModuleOn("orders");
  const [canManage, setCanManage] = useState(ordersOn);
  const [adding, setAdding] = useState(false);
  const [openOrder, setOpenOrder] = useState("");
  const [ticketForm, setTicketForm] = useState<{ reason: string; urgency: string; title: string; details: string } | null>(null);

  const load = useCallback(async () => {
    const [s, o, t] = await Promise.all([
      aiOn ? fetch(`/api/support/summaries?conversationId=${conversationId}`, { cache: "no-store" }) : null,
      ordersOn ? fetch(`/api/support/orders?conversationId=${conversationId}`, { cache: "no-store" }) : null,
      ordersOn ? fetch(`/api/support/tickets?status=all&conversationId=${conversationId}`, { cache: "no-store" }) : null,
    ]);
    if (s?.ok) setSummary((await s.json()).summary);
    if (o?.status === 403 || t?.status === 403) setCanManage(false);
    if (o?.ok) setOrders((await o.json()).orders);
    if (t?.ok) setTickets((await t.json()).tickets);
  }, [conversationId, aiOn, ordersOn]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function summarize() {
    setSummarizing(true);
    const res = await fetch("/api/support/summaries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId }) });
    const j = await res.json().catch(() => ({}));
    setSummarizing(false);
    if (!res.ok) return toast.error(j.error || "Could not write a summary");
    setSummary(j.summary);
  }

  async function patchTicket(id: string, data: Record<string, unknown>) {
    const res = await fetch(`/api/support/tickets/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(j.error || "Could not update the ticket");
    setTickets((ts) => (ts ?? []).map((t) => (t.id === id ? j.ticket : t)));
  }

  async function createTicket() {
    if (!ticketForm) return;
    const res = await fetch("/api/support/tickets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId, ...ticketForm }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(j.error || "Could not create the ticket");
    toast.success(T.ticketCreated);
    setTicketForm(null);
    setTickets((ts) => [j.ticket, ...(ts ?? [])]);
  }

  const head = "flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500";
  const small = "rounded-lg border border-slate-200 px-2 py-1 text-xs";
  return (
    <>
      {aiOn && <section className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 font-semibold text-slate-700"><Sparkles size={14} /> {T.summary}</p>
          {canReply && (
            <button type="button" disabled={summarizing} onClick={() => void summarize()} title={T.refreshSummary} aria-label={T.refreshSummary} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-50">
              <RefreshCw size={13} className={summarizing ? "animate-spin" : ""} />
            </button>
          )}
        </div>
        {summary ? (
          <>
            <p className="mt-1.5 whitespace-pre-wrap text-slate-700">{summary.body}</p>
            <p className="mt-1 text-[10px] text-slate-400">{new Date(summary.createdAt).toLocaleString()}</p>
          </>
        ) : (
          <p className="mt-1">{T.noSummary}</p>
        )}
      </section>}

      {canManage && (
        <section>
          <div className="flex items-center justify-between">
            <h4 className={head}><ShoppingBag size={13} /> {T.orderHistory}</h4>
            <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-1 text-xs font-semibold text-[var(--accent-600)]"><Plus size={13} /> {T.addOrder}</button>
          </div>
          <div className="mt-2 space-y-1.5">
            {orders && orders.length === 0 && <p className="text-xs text-slate-500">{T.noCustomerOrders}</p>}
            {(orders ?? []).map((o) => (
              <button key={o.id} type="button" onClick={() => setOpenOrder(o.id)} className="flex w-full items-center gap-2 rounded-lg border border-slate-100 p-2 text-left text-xs hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block font-mono font-semibold text-slate-800">{o.ref}</span>
                  <span className="block truncate text-slate-500">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(", ") || "—"}</span>
                </span>
                <span className="flex flex-col items-end gap-1"><StatusBadge status={o.status} />{o.total > 0 && <span className="font-semibold">{taka(o.total)}</span>}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {canManage && (
        <section>
          <div className="flex items-center justify-between">
            <h4 className={head}><TicketIcon size={13} /> {T.tickets}</h4>
            {!ticketForm && <button type="button" onClick={() => setTicketForm({ reason: "OTHER", urgency: "NORMAL", title: "", details: "" })} className="flex items-center gap-1 text-xs font-semibold text-[var(--accent-600)]"><Plus size={13} /> {T.newTicket}</button>}
          </div>
          {ticketForm && (
            <div className="mt-2 space-y-1.5 rounded-lg border border-slate-200 p-2">
              <input value={ticketForm.title} maxLength={190} placeholder={T.title} onChange={(e) => setTicketForm({ ...ticketForm, title: e.target.value })} className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
              <div className="flex gap-1.5">
                <select value={ticketForm.reason} onChange={(e) => setTicketForm({ ...ticketForm, reason: e.target.value })} aria-label={T.reason} className={small + " min-w-0 flex-1"}>
                  {Object.entries(TICKET_REASON_LABEL).filter(([k]) => k !== "UNKNOWN_IMAGE" && k !== "AI_UNANSWERED").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <select value={ticketForm.urgency} onChange={(e) => setTicketForm({ ...ticketForm, urgency: e.target.value })} aria-label={T.urgency} className={small}>
                  {Object.entries(TICKET_URGENCY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <textarea value={ticketForm.details} rows={2} maxLength={4000} placeholder={T.details} onChange={(e) => setTicketForm({ ...ticketForm, details: e.target.value })} className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" />
              <div className="flex justify-end gap-1.5">
                <button type="button" onClick={() => setTicketForm(null)} className={small}>{T.cancel}</button>
                <button type="button" onClick={() => void createTicket()} className="rounded-lg bg-[var(--accent-600)] px-2 py-1 text-xs font-semibold text-white">{T.createTicket}</button>
              </div>
            </div>
          )}
          <div className="mt-2 space-y-1.5">
            {tickets && tickets.length === 0 && !ticketForm && <p className="text-xs text-slate-500">{T.noTickets}</p>}
            {(tickets ?? []).map((t) => {
              const open = t.status === "OPEN" || t.status === "IN_PROGRESS";
              return (
                <div key={t.id} className={`rounded-lg border border-slate-100 p-2 text-xs ${open ? "" : "opacity-60"}`}>
                  <div className="flex items-start gap-2">
                    <span className="min-w-0 flex-1 font-semibold text-slate-800">{t.title}</span>
                    <UrgencyBadge urgency={t.urgency} />
                  </div>
                  {t.details && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-slate-600">{t.details}</p>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-slate-500">{TICKET_STATUS_LABEL[t.status]}</span>
                    <select value={t.assignedTo?.id ?? ""} onChange={(e) => void patchTicket(t.id, { assignedToId: e.target.value || null })} aria-label={T.assignee} className={small + " min-w-0 flex-1"}>
                      <option value="">{T.unassigned}</option>
                      {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                    <button type="button" onClick={() => void patchTicket(t.id, { status: open ? "RESOLVED" : "OPEN" })} className={small + " font-semibold"}>{open ? T.resolve : T.reopen}</button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {openOrder && <OrderDrawer key={openOrder} orderId={openOrder} onClose={() => setOpenOrder("")} onChanged={() => void load()} />}
      {adding && <OrderForm open onClose={() => setAdding(false)} onSaved={() => void load()} conversationId={conversationId} accountId={accountId} initial={contact} />}
    </>
  );
}
