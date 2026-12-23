"use client";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, X } from "lucide-react";
import { ORDER_TEXT as T } from "@/lib/support/order-strings";
import { taka, type Order } from "./types";

type CatalogOption = { id: string; name: string; price: number };
type Line = { key: number; catalogItemId: string; name: string; unitPrice: string; quantity: string };

/** Manual "Add order / Add lead" form. Prices of catalog items are taken from the catalog on the server. */
export default function OrderForm({
  open,
  onClose,
  onSaved,
  conversationId,
  accountId,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (o: Order) => void;
  conversationId?: string | null;
  accountId?: string | null;
  initial?: { customerName?: string | null; phone?: string | null; address?: string | null };
}) {
  const [catalog, setCatalog] = useState<CatalogOption[]>([]);
  const [customerName, setCustomerName] = useState(initial?.customerName ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [zone, setZone] = useState<"" | "INSIDE" | "OUTSIDE">("");
  const [deliveryCharge, setDeliveryCharge] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([{ key: 1, catalogItemId: "", name: "", unitPrice: "", quantity: "1" }]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetch("/api/support/orders/catalog" + (accountId ? "?account=" + encodeURIComponent(accountId) : ""), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j) => {
        if (!cancelled) setCatalog(j.items ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [open, accountId]);

  const estimate = useMemo(() => {
    let sum = 0;
    for (const l of lines) {
      const q = Math.max(1, Math.floor(Number(l.quantity) || 1));
      const price = l.catalogItemId ? catalog.find((c) => c.id === l.catalogItemId)?.price ?? 0 : Number(l.unitPrice) || 0;
      if (l.catalogItemId || l.name.trim()) sum += price * q;
    }
    return sum;
  }, [lines, catalog]);

  if (!open) return null;

  function setLine(key: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  async function save(status: "PENDING" | "LEAD") {
    setBusy(true);
    try {
      const items = lines
        .filter((l) => l.catalogItemId || l.name.trim())
        .map((l) => (l.catalogItemId ? { catalogItemId: l.catalogItemId, quantity: Number(l.quantity) || 1 } : { name: l.name, unitPrice: Number(l.unitPrice), quantity: Number(l.quantity) || 1 }));
      const res = await fetch("/api/support/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversationId ?? null, customerName, phone, address, zone: zone || null, deliveryCharge, note, items, status }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not save");
      toast.success(status === "LEAD" ? T.leadSaved : T.orderSaved + " · " + json.order.ref);
      onSaved(json.order);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={T.addOrder}>
      <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">{T.addOrder}</h2>
          <button type="button" onClick={onClose} aria-label={T.close} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-600">{T.customer}<input value={customerName} maxLength={120} onChange={(e) => setCustomerName(e.target.value)} className={input} /></label>
          <label className="text-xs font-medium text-slate-600">{T.phone}<input value={phone} inputMode="tel" placeholder="01XXXXXXXXX" maxLength={20} onChange={(e) => setPhone(e.target.value)} className={input} /></label>
          <label className="text-xs font-medium text-slate-600 sm:col-span-2">{T.address}<textarea rows={2} value={address} maxLength={1000} onChange={(e) => setAddress(e.target.value)} className={input} /></label>
        </div>

        <h3 className="mt-5 text-xs font-bold uppercase tracking-wide text-slate-500">{T.items}</h3>
        <div className="mt-2 space-y-2">
          {lines.map((l) => (
            <div key={l.key} className="grid grid-cols-[1fr_70px_32px] gap-2 rounded-xl bg-slate-50 p-2">
              <div className="space-y-1.5">
                <select value={l.catalogItemId} onChange={(e) => setLine(l.key, { catalogItemId: e.target.value })} className="block w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm" aria-label={T.fromCatalog}>
                  <option value="">{T.manualItem}…</option>
                  {catalog.map((c) => <option key={c.id} value={c.id}>{c.name} · {taka(c.price)}</option>)}
                </select>
                {!l.catalogItemId && (
                  <div className="grid grid-cols-[1fr_90px] gap-1.5">
                    <input value={l.name} placeholder={T.manualItem} maxLength={190} onChange={(e) => setLine(l.key, { name: e.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm" />
                    <input value={l.unitPrice} placeholder={T.price} inputMode="decimal" onChange={(e) => setLine(l.key, { unitPrice: e.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm" />
                  </div>
                )}
              </div>
              <input value={l.quantity} aria-label={T.qty} inputMode="numeric" onChange={(e) => setLine(l.key, { quantity: e.target.value })} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" />
              <button type="button" aria-label="Remove" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))} className="flex h-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white"><Trash2 size={15} /></button>
            </div>
          ))}
          <button type="button" onClick={() => setLines((ls) => [...ls, { key: Date.now(), catalogItemId: "", name: "", unitPrice: "", quantity: "1" }])} className="flex items-center gap-1 text-xs font-semibold text-[var(--accent-600)]"><Plus size={14} /> {T.addItem}</button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-600">
            {T.zone}
            <select value={zone} onChange={(e) => setZone(e.target.value as typeof zone)} className={input}>
              <option value="">{T.zoneNone}</option>
              <option value="INSIDE">{T.zoneInside}</option>
              <option value="OUTSIDE">{T.zoneOutside}</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600">{T.delivery}<input value={deliveryCharge} inputMode="decimal" placeholder={T.deliveryAuto} onChange={(e) => setDeliveryCharge(e.target.value)} className={input} /></label>
          <label className="text-xs font-medium text-slate-600 sm:col-span-2">{T.note}<textarea rows={2} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} className={input} /></label>
        </div>
        <p className="mt-3 text-sm text-slate-600">{T.subtotal}: <strong>{taka(estimate)}</strong></p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">{T.cancel}</button>
          <button type="button" disabled={busy} onClick={() => void save("LEAD")} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50">{T.saveLead}</button>
          <button type="button" disabled={busy} onClick={() => void save("PENDING")} className="rounded-lg bg-[var(--accent-600)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{T.saveOrder}</button>
        </div>
      </div>
    </div>
  );
}
