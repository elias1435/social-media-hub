import "server-only";
import { Prisma, type BusinessProfile, type SupportChannel, type SupportOrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notifySupportTeam } from "@/lib/support/notify";

// Leads & orders (brief §4.4, spec §3.5). Every amount here is computed in code from the catalog and the
// business profile; the AI only passes item ids and quantities.

export const ORDER_STATUSES = ["LEAD", "PENDING", "PROCESSING", "BOOKED", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELLED", "REFUNDED"] as const satisfies readonly SupportOrderStatus[];
export const isOrderStatus = (s: unknown): s is SupportOrderStatus => typeof s === "string" && (ORDER_STATUSES as readonly string[]).includes(s);

export type LeadFieldDef = { key: string; question: string; type: "text" | "number" | "phone"; required: boolean };

/** Used until the owner saves their own list (brief §4.4 defaults). */
export const DEFAULT_LEAD_FIELDS: LeadFieldDef[] = [
  { key: "name", question: "Customer name", type: "text", required: true },
  { key: "phone", question: "Phone number", type: "phone", required: true },
  { key: "address", question: "Full delivery address", type: "text", required: true },
  { key: "product", question: "Which product or service", type: "text", required: false },
  { key: "quantity", question: "Quantity", type: "number", required: false },
];

/** Keys the order itself stores in its own columns (the rest go to `fields`). */
const CORE_KEYS = new Set(["name", "phone", "address"]);

export const DEFAULT_ORDER_TEMPLATE = [
  "✅ Order confirmed: {{order_ref}}",
  "Name: {{customer_name}}",
  "Phone: {{phone}}",
  "Address: {{address}}",
  "",
  "{{items}}",
  "",
  "Subtotal: ৳{{subtotal}}",
  "Delivery charge: ৳{{delivery_charge}}",
  "Total: ৳{{total}}",
  "",
  "Thank you! Our team will contact you before delivery.",
].join("\n");

export const TEMPLATE_PLACEHOLDERS = ["customer_name", "phone", "address", "items", "subtotal", "delivery_charge", "total", "order_ref"] as const;

export async function loadLeadFields(organizationId: string): Promise<LeadFieldDef[]> {
  const rows = await prisma.leadField.findMany({ where: { organizationId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  if (!rows.length) return DEFAULT_LEAD_FIELDS;
  return rows.map((r) => ({ key: r.key, question: r.question, type: (["text", "number", "phone"].includes(r.type) ? r.type : "text") as LeadFieldDef["type"], required: r.required }));
}

/** Bangladesh mobile numbers: 01XXXXXXXXX, with or without +88 / 88. Returns 01XXXXXXXXX or null. */
export function normalizeBdPhone(raw: string): string | null {
  const digits = raw.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[^\d]/g, "");
  const m = /^(?:88)?(01[3-9]\d{8})$/.exec(digits);
  return m ? m[1] : null;
}

/** Validates one lead answer by field type. Returns the cleaned value or an error text. */
export function cleanLeadValue(field: LeadFieldDef, raw: unknown): { value: string } | { error: string } {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!text) return { error: `${field.key} is empty` };
  if (field.type === "phone") {
    const phone = normalizeBdPhone(text);
    return phone ? { value: phone } : { error: `${field.key} is not a valid Bangladesh mobile number (01XXXXXXXXX)` };
  }
  if (field.type === "number") {
    const n = Number(text.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
    return Number.isFinite(n) && n >= 0 ? { value: String(n) } : { error: `${field.key} must be a number` };
  }
  return { value: text.slice(0, 1000) };
}

const money = (n: number) => Math.round(n * 100) / 100;
export const fmtMoney = (n: number | Prisma.Decimal) => {
  const v = Number(n);
  return Number.isInteger(v) ? v.toLocaleString("en-US") : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export type Zone = "INSIDE" | "OUTSIDE";

export function deliveryChargeFor(profile: BusinessProfile | null, zone: Zone | null): number | null {
  const v = zone === "OUTSIDE" ? profile?.deliveryChargeOutside : zone === "INSIDE" ? profile?.deliveryChargeInside : null;
  return v == null ? null : Number(v);
}

export type QuoteLine = { catalogItemId: string | null; name: string; unitPrice: number; quantity: number; lineTotal: number };
export type Quote = { lines: QuoteLine[]; subtotal: number; deliveryCharge: number; total: number; missing: string[] };

/** Items sold per square foot easily pass 1,000 (a 10×164 ft roll is 1,640), and a capped quantity would quote too low. */
export const MAX_ORDER_QUANTITY = 100_000;

/** Prices catalog items for an order. Unknown ids are reported in `missing`, never priced. */
export async function quoteCatalogItems(
  scope: { organizationId: string; socialAccountId: string | null },
  items: Array<{ id: string; quantity: number }>,
  profile: BusinessProfile | null,
  zone: Zone | null,
): Promise<Quote> {
  const wanted = items.filter((i) => typeof i.id === "string" && i.id).slice(0, 20);
  // Same scope as the AI's search_catalog: organization-wide items plus this page/number's own items.
  const where: Prisma.CatalogItemWhereInput = scope.socialAccountId
    ? { organizationId: scope.organizationId, active: true, OR: [{ socialAccountId: null }, { socialAccountId: scope.socialAccountId }] }
    : { organizationId: scope.organizationId, active: true };
  const rows = await prisma.catalogItem.findMany({ where: { AND: [where, { id: { in: wanted.map((i) => i.id) } }] } });
  const lines: QuoteLine[] = [];
  const missing: string[] = [];
  for (const w of wanted) {
    const row = rows.find((r) => r.id === w.id);
    const quantity = Math.max(1, Math.min(MAX_ORDER_QUANTITY, Math.floor(Number(w.quantity) || 1)));
    if (!row) {
      missing.push(w.id);
      continue;
    }
    const unitPrice = Number(row.price);
    lines.push({ catalogItemId: row.id, name: row.name, unitPrice, quantity, lineTotal: money(unitPrice * quantity) });
  }
  return totals(lines, deliveryChargeFor(profile, zone) ?? 0, missing);
}

export function totals(lines: QuoteLine[], deliveryCharge: number, missing: string[] = []): Quote {
  const subtotal = money(lines.reduce((s, l) => s + l.lineTotal, 0));
  return { lines, subtotal, deliveryCharge: money(deliveryCharge), total: money(subtotal + deliveryCharge), missing };
}

function randomPart() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 4; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}

export function newOrderRef(now = new Date(), timezone = "Asia/Dhaka") {
  let ymd: string;
  try {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "2-digit", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
    ymd = g("year") + g("month") + g("day");
  } catch {
    ymd = now.toISOString().slice(2, 10).replace(/-/g, "");
  }
  return `ORD-${ymd}-${randomPart()}`;
}

export type TemplateOrder = { ref: string; customerName: string | null; phone: string | null; address: string | null; lines: Array<Pick<QuoteLine, "name" | "unitPrice" | "quantity" | "lineTotal">>; subtotal: number; deliveryCharge: number; total: number };

/** Fills the confirmation template. The result is sent verbatim; the AI never rewrites it. */
export function renderOrderTemplate(template: string | null | undefined, o: TemplateOrder) {
  const items = o.lines.map((l) => `• ${l.name} × ${l.quantity} = ৳${fmtMoney(l.lineTotal)}`).join("\n");
  const values: Record<(typeof TEMPLATE_PLACEHOLDERS)[number], string> = {
    customer_name: o.customerName ?? "",
    phone: o.phone ?? "",
    address: o.address ?? "",
    items,
    subtotal: fmtMoney(o.subtotal),
    delivery_charge: fmtMoney(o.deliveryCharge),
    total: fmtMoney(o.total),
    order_ref: o.ref,
  };
  const body = (template?.trim() || DEFAULT_ORDER_TEMPLATE).replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (all, key: string) => (key in values ? values[key as keyof typeof values] : all));
  return body.slice(0, 3000);
}

export async function orderTemplateFor(organizationId: string) {
  const s = await prisma.organizationSetting.findUnique({ where: { organizationId }, select: { orderTemplate: true } });
  return s?.orderTemplate?.trim() || DEFAULT_ORDER_TEMPLATE;
}

type Actor = { type: "AI" | "STAFF" | "SYSTEM"; userId?: string | null };

export async function addOrderEvent(orderId: string, actor: Actor, action: string, details?: Record<string, unknown>) {
  await prisma.supportOrderEvent.create({ data: { orderId, actorType: actor.type, actorUserId: actor.userId ?? null, action, details: details ? (details as Prisma.InputJsonValue) : Prisma.DbNull } });
}

/** Splits lead answers into the order's own columns and the extra `fields` JSON. */
export function splitLeadAnswers(answers: Record<string, string>) {
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(answers)) if (!CORE_KEYS.has(k)) fields[k] = v;
  return { customerName: answers.name ?? null, phone: answers.phone ?? null, address: answers.address ?? null, fields };
}

/** The open lead of a conversation (status LEAD), created on first use. */
export async function upsertLead(conv: { id: string; organizationId: string; socialAccountId: string; channel: SupportChannel }, answers: Record<string, string>, actor: Actor) {
  const existing = await prisma.supportOrder.findFirst({ where: { conversationId: conv.id, status: "LEAD" }, orderBy: { createdAt: "desc" } });
  const split = splitLeadAnswers(answers);
  const timezone = (await prisma.organizationSetting.findUnique({ where: { organizationId: conv.organizationId }, select: { timezone: true } }))?.timezone ?? "Asia/Dhaka";
  if (existing) {
    const merged = { ...((existing.fields as Record<string, string> | null) ?? {}), ...split.fields };
    const order = await prisma.supportOrder.update({
      where: { id: existing.id },
      data: { customerName: split.customerName ?? undefined, phone: split.phone ?? undefined, address: split.address ?? undefined, fields: merged },
    });
    await addOrderEvent(order.id, actor, "LEAD_UPDATED", { keys: Object.keys(answers) });
    return order;
  }
  for (let i = 0; i < 4; i++) {
    try {
      const order = await prisma.supportOrder.create({
        data: { organizationId: conv.organizationId, conversationId: conv.id, socialAccountId: conv.socialAccountId, channel: conv.channel, ref: newOrderRef(new Date(), timezone), status: "LEAD", ...split, createdBy: actor.type === "AI" ? "AI" : "STAFF", createdById: actor.userId ?? null },
      });
      await addOrderEvent(order.id, actor, "LEAD_CREATED", { keys: Object.keys(answers) });
      return order;
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
  }
  throw new Error("Could not create a lead reference");
}

export type CreateOrderInput = {
  organizationId: string;
  conversation: { id: string; socialAccountId: string; channel: SupportChannel; assignedToId: string | null; contactName: string | null } | null;
  quote: Quote;
  zone: Zone | null;
  customerName: string | null;
  phone: string | null;
  address: string | null;
  fields?: Record<string, string>;
  note?: string | null;
  status?: SupportOrderStatus;
  actor: Actor;
};

/**
 * Creates a confirmed order (status PENDING by default). When the conversation has an open lead, the lead
 * becomes the order so its reference stays the same.
 */
export async function createOrder(input: CreateOrderInput) {
  const timezone = (await prisma.organizationSetting.findUnique({ where: { organizationId: input.organizationId }, select: { timezone: true } }))?.timezone ?? "Asia/Dhaka";
  const lead = input.conversation ? await prisma.supportOrder.findFirst({ where: { conversationId: input.conversation.id, status: "LEAD" }, orderBy: { createdAt: "desc" } }) : null;
  const status = input.status ?? "PENDING";
  const data = {
    status,
    customerName: input.customerName,
    phone: input.phone,
    address: input.address,
    deliveryZone: input.zone,
    subtotal: input.quote.subtotal,
    deliveryCharge: input.quote.deliveryCharge,
    total: input.quote.total,
    note: input.note ?? null,
    confirmedAt: status === "LEAD" ? null : new Date(),
    fields: { ...((lead?.fields as Record<string, string> | null) ?? {}), ...(input.fields ?? {}) },
  };
  const items = input.quote.lines.map((l) => ({ catalogItemId: l.catalogItemId, name: l.name.slice(0, 190), unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: l.lineTotal }));
  let order;
  if (lead) {
    order = await prisma.$transaction(async (tx) => {
      await tx.supportOrderItem.deleteMany({ where: { orderId: lead.id } });
      return tx.supportOrder.update({ where: { id: lead.id }, data: { ...data, createdBy: input.actor.type === "AI" ? "AI" : lead.createdBy, items: { create: items } } });
    });
  } else {
    for (let i = 0; i < 4 && !order; i++) {
      try {
        order = await prisma.supportOrder.create({
          data: {
            ...data,
            organizationId: input.organizationId,
            conversationId: input.conversation?.id ?? null,
            socialAccountId: input.conversation?.socialAccountId ?? null,
            channel: input.conversation?.channel ?? null,
            ref: newOrderRef(new Date(), timezone),
            createdBy: input.actor.type === "AI" ? "AI" : "STAFF",
            createdById: input.actor.userId ?? null,
            items: { create: items },
          },
        });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      }
    }
    if (!order) throw new Error("Could not create an order reference");
  }
  await addOrderEvent(order.id, input.actor, status === "LEAD" ? "LEAD_CREATED" : "ORDER_CONFIRMED", { total: input.quote.total, items: items.length });
  if (input.conversation && status !== "LEAD") {
    await notifySupportTeam(
      { id: input.conversation.id, organizationId: input.organizationId, assignedToId: input.conversation.assignedToId, contactName: input.conversation.contactName },
      "New order " + order.ref,
      `${input.actor.type === "AI" ? "The AI took an order" : "A new order was added"}: ৳${fmtMoney(input.quote.total)}.`,
    ).catch(() => null);
  }
  return order;
}

/** Whether the AI may still cancel this order itself (brief §4.4 post-confirmation rules). */
export function aiMayChange(order: { status: SupportOrderStatus; confirmedAt: Date | null; createdAt: Date }, windowHours: number) {
  if (order.status !== "PENDING") return false;
  const since = (order.confirmedAt ?? order.createdAt).getTime();
  return Date.now() - since <= Math.max(0, windowHours) * 3_600_000;
}

/** Serialises an order for the browser. */
export function serializeOrder(o: Prisma.SupportOrderGetPayload<{ include: { items: true } }> & { conversation?: { contactName: string | null; externalThreadId: string } | null }) {
  return {
    id: o.id,
    ref: o.ref,
    status: o.status,
    channel: o.channel,
    conversationId: o.conversationId,
    customerName: o.customerName ?? o.conversation?.contactName ?? null,
    phone: o.phone,
    address: o.address,
    fields: (o.fields as Record<string, string> | null) ?? {},
    deliveryZone: o.deliveryZone,
    subtotal: Number(o.subtotal),
    deliveryCharge: Number(o.deliveryCharge),
    total: Number(o.total),
    note: o.note,
    createdBy: o.createdBy,
    confirmedAt: o.confirmedAt?.toISOString() ?? null,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    items: o.items.map((i) => ({ id: i.id, catalogItemId: i.catalogItemId, name: i.name, unitPrice: Number(i.unitPrice), quantity: i.quantity, lineTotal: Number(i.lineTotal) })),
  };
}

export type SerializedOrder = ReturnType<typeof serializeOrder>;

/** Date presets for the leads page (brief §4.4): today, yesterday, 3/7/30 days, custom. */
export function rangeFor(preset: string | null, from: string | null, to: string | null, timezone: string): { gte?: Date; lt?: Date } {
  const startOfLocalDay = (d: Date) => {
    // Offset of the org timezone at that moment, in minutes.
    const local = new Date(d.toLocaleString("en-US", { timeZone: timezone }));
    const offset = local.getTime() - d.getTime();
    const l = new Date(d.getTime() + offset);
    l.setUTCHours(0, 0, 0, 0);
    return new Date(l.getTime() - offset);
  };
  const now = new Date();
  const today = startOfLocalDay(now);
  const day = 86_400_000;
  switch (preset) {
    case "today":
      return { gte: today };
    case "yesterday":
      return { gte: new Date(today.getTime() - day), lt: today };
    case "3d":
      return { gte: new Date(today.getTime() - 2 * day) };
    case "7d":
      return { gte: new Date(today.getTime() - 6 * day) };
    case "30d":
      return { gte: new Date(today.getTime() - 29 * day) };
    case "custom": {
      const r: { gte?: Date; lt?: Date } = {};
      if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) r.gte = startOfLocalDay(new Date(from + "T12:00:00Z"));
      if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) r.lt = new Date(startOfLocalDay(new Date(to + "T12:00:00Z")).getTime() + day);
      return r;
    }
    default:
      return {};
  }
}

export function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formulas and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return '"' + safe.replace(/"/g, '""') + '"';
}
