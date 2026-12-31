import "server-only";
import type { BusinessProfile } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AiToolDef } from "@/lib/ai/types";
import type { EffectiveAiSettings } from "@/lib/support/ai-config";
import type { ToolScope, ToolState } from "@/lib/support/ai-tools";
import { addOrderEvent, aiMayChange, cleanLeadValue, createOrder, deliveryChargeFor, orderTemplateFor, quoteCatalogItems, renderOrderTemplate, upsertLead, type LeadFieldDef, type Zone } from "@/lib/support/orders";
import { createTicket } from "@/lib/support/tickets";

// Phase 4 AI tools: collect lead details, quote, take the order, cancel within the change window.
// Amounts come from code only; the confirmation text is the owner's template, sent verbatim.

export function orderToolDefs(leadFields: LeadFieldDef[]): AiToolDef[] {
  const fieldList = leadFields.map((f) => `${f.key} (${f.question}${f.required ? ", required" : ""}${f.type === "phone" ? ", Bangladesh mobile number" : ""})`).join("; ");
  return [
    {
      name: "save_lead_details",
      description: `Save order details the customer has given. Fields: ${fieldList}. Call it as soon as the customer shares any of them. Never ask again for a field that is already saved.`,
      parameters: {
        type: "object",
        properties: { fields: { type: "object", description: "Field key → the customer's answer", properties: Object.fromEntries(leadFields.map((f) => [f.key, { type: "string", description: f.question }])) } },
        required: ["fields"],
      },
    },
    {
      name: "quote_order",
      description: "Calculate the exact price of an order (items × quantity + delivery charge). Use the result to tell the customer the total and ask them to confirm. Never add up prices yourself.",
      parameters: {
        type: "object",
        properties: {
          items: { type: "array", items: { type: "object", properties: { item_id: { type: "string", description: "item_id from get_price" }, quantity: { type: "number" } }, required: ["item_id", "quantity"] } },
          delivery_zone: { type: "string", enum: ["inside", "outside"], description: "inside = inside the city (e.g. inside Dhaka), outside = outside the city" },
        },
        required: ["items"],
      },
    },
    {
      name: "create_order",
      description:
        "Place the order ONLY after the customer clearly confirmed the quoted items and total, and all required details are saved. The confirmation message is sent automatically from the business's template; do not write your own order summary.",
      parameters: {
        type: "object",
        properties: {
          items: { type: "array", items: { type: "object", properties: { item_id: { type: "string" }, quantity: { type: "number" } }, required: ["item_id", "quantity"] } },
          delivery_zone: { type: "string", enum: ["inside", "outside"] },
        },
        required: ["items", "delivery_zone"],
      },
    },
    {
      name: "cancel_or_change_order",
      description: "The customer wants to cancel or change an order they already placed. The system decides whether it can be done now or the team must handle it.",
      parameters: { type: "object", properties: { action: { type: "string", enum: ["cancel", "change"] }, order_ref: { type: "string", description: "Order reference if the customer gave one" }, details: { type: "string", description: "What the customer wants changed, in a few words" } }, required: ["action"] },
    },
  ];
}

const ORDER_TOOLS = new Set(["save_lead_details", "quote_order", "create_order", "cancel_or_change_order"]);
export const isOrderTool = (name: string) => ORDER_TOOLS.has(name);

function parseItems(raw: unknown) {
  return (Array.isArray(raw) ? raw : [])
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
    .map((x) => ({ id: typeof x.item_id === "string" ? x.item_id : "", quantity: Number(x.quantity) || 1 }))
    .filter((x) => x.id)
    .slice(0, 20);
}

const zoneOf = (v: unknown): Zone | null => (v === "inside" ? "INSIDE" : v === "outside" ? "OUTSIDE" : null);

async function currentAnswers(scope: ToolScope, state: ToolState): Promise<Record<string, string>> {
  if (scope.sandbox || !scope.conversationId) return { ...state.lead };
  const [conv, lead] = await Promise.all([
    prisma.supportConversation.findUnique({ where: { id: scope.conversationId }, select: { contactName: true, contactPhone: true, contactAddress: true } }),
    prisma.supportOrder.findFirst({ where: { conversationId: scope.conversationId, status: "LEAD" }, orderBy: { createdAt: "desc" } }),
  ]);
  const out: Record<string, string> = {};
  if (conv?.contactName) out.name = conv.contactName;
  if (conv?.contactPhone) out.phone = conv.contactPhone;
  if (conv?.contactAddress) out.address = conv.contactAddress;
  if (lead) {
    if (lead.customerName) out.name = lead.customerName;
    if (lead.phone) out.phone = lead.phone;
    if (lead.address) out.address = lead.address;
    for (const [k, v] of Object.entries((lead.fields as Record<string, string> | null) ?? {})) if (typeof v === "string") out[k] = v;
  }
  return { ...out, ...state.lead };
}

export async function runOrderTool(name: string, args: Record<string, unknown>, scope: ToolScope, settings: EffectiveAiSettings, profile: BusinessProfile | null, state: ToolState): Promise<{ content: string; isError?: boolean }> {
  const leadFields = state.leadFields;
  if (name === "save_lead_details") {
    const raw = args.fields && typeof args.fields === "object" ? (args.fields as Record<string, unknown>) : {};
    const saved: Record<string, string> = {};
    const errors: string[] = [];
    for (const f of leadFields) {
      if (!(f.key in raw)) continue;
      const r = cleanLeadValue(f, raw[f.key]);
      if ("value" in r) saved[f.key] = r.value;
      else errors.push(r.error);
    }
    if (Object.keys(saved).length) {
      Object.assign(state.lead, saved);
      if (!scope.sandbox && scope.conversationId) {
        const conv = await prisma.supportConversation.findUnique({ where: { id: scope.conversationId }, select: { id: true, organizationId: true, socialAccountId: true, channel: true } });
        if (conv) {
          await upsertLead(conv, saved, { type: "AI" });
          const contact: Record<string, string> = {};
          if (saved.name) contact.contactName = saved.name.slice(0, 120);
          if (saved.phone) contact.contactPhone = saved.phone;
          if (saved.address) contact.contactAddress = saved.address.slice(0, 1000);
          if (Object.keys(contact).length) await prisma.supportConversation.update({ where: { id: conv.id }, data: contact });
        }
      }
      state.detailsSaved = true;
    }
    const answers = await currentAnswers(scope, state);
    const missing = leadFields.filter((f) => f.required && !answers[f.key]).map((f) => ({ key: f.key, question: f.question }));
    return { content: JSON.stringify({ saved: Object.keys(saved), errors, still_missing_required: missing }), isError: !Object.keys(saved).length && errors.length > 0 };
  }

  if (name === "quote_order" || name === "create_order") {
    const items = parseItems(args.items);
    if (!items.length) return { content: JSON.stringify({ error: "No items. Use the item_id from get_price." }), isError: true };
    // Only exact items: the size and color must have been settled with get_price in this turn.
    if (items.some((i) => !state.priced.has(i.id))) return { content: JSON.stringify({ error: "Call get_price first for each item, with the size and color the customer chose, and use its item_id." }), isError: true };
    const zone = zoneOf(args.delivery_zone);
    const quote = await quoteCatalogItems({ organizationId: scope.organizationId, socialAccountId: scope.socialAccountId }, items.map((i) => ({ id: i.id, quantity: i.quantity })), profile, zone);
    if (quote.missing.length || !quote.lines.length) return { content: JSON.stringify({ error: "Some items are not in the catalog. Search again; do not guess.", unknown_ids: quote.missing }), isError: true };
    const charge = deliveryChargeFor(profile, zone);
    // Let the price check accept exactly these computed numbers.
    state.exact.push(quote.subtotal, quote.total, quote.deliveryCharge, ...quote.lines.map((l) => l.lineTotal), ...quote.lines.map((l) => l.unitPrice));
    if (name === "quote_order") {
      return {
        content: JSON.stringify({
          currency: "BDT (৳)",
          lines: quote.lines.map((l) => ({ name: l.name, unit_price: l.unitPrice, quantity: l.quantity, line_total: l.lineTotal })),
          subtotal: quote.subtotal,
          delivery_charge: zone ? charge : null,
          total: zone ? quote.total : null,
          note: zone ? (charge == null ? "The delivery charge for this zone is not set: say the team will confirm it." : "Tell the customer the total and ask them to confirm.") : "Ask whether delivery is inside or outside the city to get the delivery charge.",
        }),
      };
    }
    if (!zone) return { content: JSON.stringify({ error: "Ask whether delivery is inside or outside the city first." }), isError: true };
    if (charge == null) {
      state.handoff = state.handoff ?? "Order needs a delivery charge that is not set";
      state.handoffCategory = state.handoffCategory ?? "ORDER_CHANGE";
      return { content: JSON.stringify({ error: "The delivery charge is not set up, so the order cannot be placed automatically. Tell the customer the team will confirm the order shortly." }), isError: true };
    }
    const answers = await currentAnswers(scope, state);
    const missing = leadFields.filter((f) => f.required && !answers[f.key]);
    // The test arena does not remember details between test messages, so it shows the confirmation anyway.
    if (missing.length && !scope.sandbox) return { content: JSON.stringify({ error: "Required details are missing. Ask for them, save them with save_lead_details, then try again.", missing: missing.map((f) => ({ key: f.key, question: f.question })) }), isError: true };
    if (!scope.sandbox && answers.phone && !/^01[3-9]\d{8}$/.test(answers.phone)) return { content: JSON.stringify({ error: "The phone number is not a valid Bangladesh mobile number. Ask the customer again." }), isError: true };

    const template = await orderTemplateFor(scope.organizationId);
    if (scope.sandbox || !scope.conversationId) {
      state.orderConfirmation = renderOrderTemplate(template, { ref: "ORD-TEST-0000", customerName: answers.name ?? null, phone: answers.phone ?? null, address: answers.address ?? null, lines: quote.lines, subtotal: quote.subtotal, deliveryCharge: quote.deliveryCharge, total: quote.total });
      return { content: JSON.stringify({ ok: true, order_ref: "ORD-TEST-0000", note: "Test only: nothing was saved. The confirmation is sent automatically; do not repeat it.", ...(missing.length ? { in_a_real_chat_first_ask_for: missing.map((f) => f.question) } : {}) }) };
    }
    const conv = await prisma.supportConversation.findUnique({ where: { id: scope.conversationId }, select: { id: true, socialAccountId: true, channel: true, assignedToId: true, contactName: true } });
    if (!conv) return { content: JSON.stringify({ error: "Conversation not found" }), isError: true };
    const extra: Record<string, string> = {};
    for (const [k, v] of Object.entries(answers)) if (!["name", "phone", "address"].includes(k)) extra[k] = v;
    const order = await createOrder({ organizationId: scope.organizationId, conversation: conv, quote, zone, customerName: answers.name ?? null, phone: answers.phone ?? null, address: answers.address ?? null, fields: extra, actor: { type: "AI" } });
    state.orderId = order.id;
    state.orderConfirmation = renderOrderTemplate(template, { ref: order.ref, customerName: order.customerName, phone: order.phone, address: order.address, lines: quote.lines, subtotal: quote.subtotal, deliveryCharge: quote.deliveryCharge, total: quote.total });
    return { content: JSON.stringify({ ok: true, order_ref: order.ref, note: "The order is saved and the confirmation is sent automatically. Do not write another summary." }) };
  }

  if (name === "cancel_or_change_order") {
    const action = args.action === "change" ? "change" : "cancel";
    const details = typeof args.details === "string" ? args.details.trim().slice(0, 300) : "";
    if (scope.sandbox || !scope.conversationId) {
      return { content: JSON.stringify({ ok: true, note: "Test only: in a real chat the order would be cancelled within the change window, otherwise the team gets a ticket." }) };
    }
    const ref = typeof args.order_ref === "string" ? args.order_ref.trim().toUpperCase() : "";
    const order = await prisma.supportOrder.findFirst({
      where: { conversationId: scope.conversationId, status: { notIn: ["LEAD"] }, ...(ref ? { ref } : {}) },
      orderBy: { createdAt: "desc" },
    });
    if (!order) return { content: JSON.stringify({ error: "No order found for this customer. Ask for the order reference or hand off to the team." }), isError: true };
    if (action === "cancel" && aiMayChange(order, settings.orderChangeWindowHours)) {
      await prisma.supportOrder.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
      await addOrderEvent(order.id, { type: "AI" }, "STATUS_CHANGED", { from: order.status, to: "CANCELLED", reason: details || "Customer cancelled in chat" });
      return { content: JSON.stringify({ ok: true, order_ref: order.ref, status: "CANCELLED", note: "Tell the customer the order is cancelled." }) };
    }
    await createTicket({ organizationId: scope.organizationId, conversationId: scope.conversationId, orderId: order.id, reason: action === "cancel" ? "CANCELLATION" : "ORDER_CHANGE", details: `${order.ref}: ${details || action}`, createdBy: "AI", quiet: true });
    state.handoff = state.handoff ?? `Customer wants to ${action} order ${order.ref}`;
    state.handoffCategory = state.handoffCategory ?? (action === "cancel" ? "CANCELLATION" : "ORDER_CHANGE");
    state.ticketCreated = true;
    return { content: JSON.stringify({ ok: false, order_ref: order.ref, note: "The team will handle this. Tell the customer a team member will confirm shortly." }) };
  }
  return { content: JSON.stringify({ error: "Unknown tool" }), isError: true };
}
