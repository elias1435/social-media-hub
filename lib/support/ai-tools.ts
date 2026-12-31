import "server-only";
import type { BusinessProfile, CatalogItem, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AiToolDef } from "@/lib/ai/types";
import type { EffectiveAiSettings } from "@/lib/support/ai-config";
import { isOrderTool, orderToolDefs, runOrderTool } from "@/lib/support/ai-order-tools";
import type { LeadFieldDef } from "@/lib/support/orders";
import { extractAmounts } from "@/lib/ai/guardrails";
import { groupProducts, narrow, optionsOf, unconfirmed, type ChatLine, type Variant } from "@/lib/support/catalog-options";
import { rankCatalogItems } from "@/lib/support/catalog-search";
import { absoluteMediaUrl } from "@/lib/support/catalog-media-path";
import { isTicketReason, type TicketReason } from "@/lib/support/tickets";

/** What the tools are allowed to touch: one organization, one page/number, one conversation (spec §5.3). */
export type ToolScope = { organizationId: string; socialAccountId: string; conversationId: string | null; sandbox: boolean };

export type ToolState = {
  /** The conversation so far, to check that the customer really chose the size/color the AI asks a price for. */
  chat: ChatLine[];
  /** Catalog items whose price was given this turn. Only these can be quoted or ordered. */
  priced: Set<string>;
  prices: number[];
  charges: number[];
  images: string[];
  videos: string[];
  handoff: string | null;
  detailsSaved: boolean;
  // Phase 4 (orders and tickets)
  leadFields: LeadFieldDef[];
  /** Lead answers given in this turn (the sandbox keeps them only here). */
  lead: Record<string, string>;
  /** Amounts computed in code this turn (order quotes); the price check accepts them as they are. */
  exact: number[];
  /** Rendered confirmation template: replaces the model's text, sent verbatim. */
  orderConfirmation: string | null;
  orderId: string | null;
  handoffCategory: TicketReason | null;
  ticketCreated: boolean;
};

export function newToolState(profile: BusinessProfile | null, leadFields: LeadFieldDef[], chat: ChatLine[] = []): ToolState {
  return { chat, priced: new Set(), prices: [], charges: chargesOf(profile), images: [], videos: [], handoff: null, detailsSaved: false, leadFields, lead: {}, exact: [], orderConfirmation: null, orderId: null, handoffCategory: null, ticketCreated: false };
}

const MAX_PRODUCTS = 6;
const MAX_LISTED = 20;
// Leaves room for an order with several different items. Every size and color still needs the customer's own choice.
const MAX_PRICES = 10;

const num = (v: unknown) => (v == null ? null : Number(v));

export function catalogScope(scope: Pick<ToolScope, "organizationId" | "socialAccountId">): Prisma.CatalogItemWhereInput {
  return { organizationId: scope.organizationId, active: true, OR: [{ socialAccountId: null }, { socialAccountId: scope.socialAccountId }] };
}

export function imagesOf(item: Pick<CatalogItem, "images">): string[] {
  return httpsMedia(item.images).slice(0, 4);
}

export function videosOf(item: Pick<CatalogItem, "videos">): string[] {
  return httpsMedia(item.videos);
}

/** Meta downloads catalog media by link, so uploads get the hub's own address in front. */
function httpsMedia(raw: unknown): string[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((u): u is string => typeof u === "string")
    .map(absoluteMediaUrl)
    .filter((u) => u.startsWith("https://"));
}

export function chargesOf(profile: BusinessProfile | null): number[] {
  return [profile?.deliveryChargeInside, profile?.deliveryChargeOutside].map(num).filter((n): n is number => n != null && Number.isFinite(n));
}

export function toolDefs(settings: EffectiveAiSettings, leadFields: LeadFieldDef[] = []): AiToolDef[] {
  const defs: AiToolDef[] = [
    {
      name: "search_catalog",
      description: "Search the business's products/services and see which sizes, weights and colors each one has. Call it before mentioning any product or availability. It does not return prices: use get_price once the customer has chosen.",
      parameters: { type: "object", properties: { query: { type: "string", description: "Keywords from the customer's message (any language). Empty to list popular items." } }, required: ["query"] },
    },
    {
      name: "get_price",
      description: "The ONLY source of prices. Gives the price of one exact product after the customer has chosen every option it has (size, GSM, color…). Pass only what the customer said or confirmed, never a guess. If something is still open, it returns the remaining options to ask about.",
      parameters: {
        type: "object",
        properties: {
          product: { type: "string", description: "Product name exactly as in search_catalog" },
          choices: { type: "array", items: { type: "string" }, description: "The customer's choices, written as in the options of search_catalog, e.g. [\"20x24 inch\", \"300 GSM\"]. Empty when the product has no options." },
        },
        required: ["product", "choices"],
      },
    },
    {
      name: "get_business_info",
      description: "Business details: delivery charges and zones, payment methods, opening hours, delivery/refund policy, phone.",
      parameters: { type: "object", properties: {} },
    },
    {
      name: "save_customer_details",
      description: "Save the customer's name, phone number or delivery address when they share it.",
      parameters: { type: "object", properties: { name: { type: "string" }, phone: { type: "string" }, address: { type: "string" } } },
    },
    {
      name: "handoff_to_human",
      description: "Hand the conversation to a human team member: when information is missing, the customer asks for a person, complains, wants to order or change an order, or you are unsure.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string", description: "Short reason for the team" },
          category: { type: "string", enum: ["HUMAN_REQUEST", "COMPLAINT", "REFUND", "CANCELLATION", "PAYMENT", "AI_UNANSWERED", "ORDER_CHANGE", "OTHER"], description: "Why the team is needed (creates a ticket)" },
        },
        required: ["reason"],
      },
    },
    ...(leadFields.length ? orderToolDefs(leadFields) : []),
  ];
  if (settings.photoPolicy !== "NEVER_LINK") {
    defs.push({
      name: "send_product_images",
      description: "Send catalog photos of products to the customer after your text reply." + (settings.photoPolicy === "WHEN_ASKED" ? " Only when the customer asks for pictures." : ""),
      parameters: { type: "object", properties: { item_ids: { type: "array", items: { type: "string" }, description: "photo_item_id from search_catalog, or item_id from get_price" } }, required: ["item_ids"] },
    });
    defs.push({
      name: "send_product_video",
      description: "Send the catalog video of one product to the customer after your text reply. Only when the customer asks for a video and search_catalog shows the item has one.",
      parameters: { type: "object", properties: { item_id: { type: "string", description: "video_item_id from search_catalog, or item_id from get_price" } }, required: ["item_id"] },
    });
  }
  return defs;
}

/** The price of one exact variant, or what the customer still has to choose. */
async function getPrice(args: Record<string, unknown>, scope: ToolScope, state: ToolState) {
  const wanted = typeof args.product === "string" ? args.product : "";
  const choices = (Array.isArray(args.choices) ? args.choices : []).filter((c): c is string => typeof c === "string" && Boolean(c.trim())).slice(0, 10);
  const all = await prisma.catalogItem.findMany({ where: catalogScope(scope), orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const products = groupProducts(all);
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const byName = products.find((p) => same(p.product, wanted));
  // The model may pass the full row name ("Geo Bag 20x24 inch, 300 GSM") as the product.
  const byRow = byName ? undefined : products.find((p) => p.variants.some((v) => same(v.item.name, wanted)));
  const product = byName ?? byRow;
  if (!product) return { price: null, note: "Unknown product. Use the product name exactly as in search_catalog.", similar: groupProducts(rankCatalogItems(all, wanted)).slice(0, MAX_PRODUCTS).map((p) => p.product) };
  if (byRow) choices.unshift(wanted);

  const { variants: left, unknown } = narrow(product.variants, choices);
  if (unknown.length) {
    return { price: null, not_available: unknown, options: optionsOf(left), note: "These choices are not in the catalog together with the others. Say so, and offer the options that exist or say the team will confirm. Do not quote a price." };
  }
  const variant = single(left, scope);
  if (!variant) {
    const options = optionsOf(left);
    if (!Object.keys(options).length) return { price: null, note: "The catalog has different prices for this item. Say the team will confirm the price, ask for the phone number and call handoff_to_human." };
    return { price: null, still_to_choose: options, ...(left.length <= 10 ? { matching: left.map((v) => v.item.name) } : {}), note: "Ask the customer for what is still open in one short question. Do not call get_price for each option." };
  }
  const guessed = unconfirmed(product.variants, variant, choices, state.chat);
  if (guessed.length) {
    return { price: null, not_confirmed: guessed, options: optionsOf(product.variants), note: "The customer has not chosen this yet. Ask which one they want. If you understood it from their words, ask them to confirm that one value." };
  }
  const item = variant.item;
  if (!state.priced.has(item.id) && state.priced.size >= MAX_PRICES) {
    return { price: null, note: "Enough prices for one reply. Give the ones you have and ask which one the customer wants." };
  }
  state.priced.add(item.id);
  state.prices.push(Number(item.price));
  if (item.oldPrice != null) state.prices.push(Number(item.oldPrice));
  return {
    item_id: item.id,
    name: item.name,
    currency: "BDT (৳)",
    price: Number(item.price),
    old_price: num(item.oldPrice),
    details: item.details?.slice(0, 600) ?? null,
    stock_note: item.stockNote,
    link: item.link,
    photos: imagesOf(item).length,
    videos: videosOf(item).length,
    note: "Name the product with its size and color next to the price, so the customer can see it is the right one.",
  };
}

/** One row, also when the same item is in the catalog twice (imported twice, or also set for this page/number). */
function single(left: Variant<CatalogItem>[], scope: ToolScope): Variant<CatalogItem> | null {
  if (new Set(left.map((v) => v.item.name.trim().toLowerCase())).size > 1) return null;
  const own = left.filter((v) => v.item.socialAccountId === scope.socialAccountId);
  const rows = own.length ? own : left;
  return new Set(rows.map((v) => `${v.item.price}|${v.item.oldPrice}`)).size === 1 ? rows[0] : null;
}

/** Runs one tool call. Returns JSON text for the model; never throws. */
export async function runTool(name: string, args: Record<string, unknown>, scope: ToolScope, settings: EffectiveAiSettings, profile: BusinessProfile | null, state: ToolState): Promise<{ content: string; isError?: boolean }> {
  try {
    if (name === "search_catalog") {
      const query = typeof args.query === "string" ? args.query : "";
      const all = await prisma.catalogItem.findMany({ where: catalogScope(scope), orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
      const found = groupProducts(rankCatalogItems(all, query));
      if (!found.length) return { content: JSON.stringify({ products: [], note: "No matching item. Do not guess a product or a price: say the team will confirm and ask for their phone number." }) };
      if (!query.trim()) return { content: JSON.stringify({ products: found.slice(0, MAX_LISTED).map((p) => p.product), note: "Search for one of these to see its options." }) };
      // Options come from every row of the product, not only from the rows that matched the query.
      const products = groupProducts(all);
      const complete = found.slice(0, MAX_PRODUCTS).map((f) => products.find((p) => p.variants.some((v) => v.item.id === f.variants[0].item.id)) ?? f);
      return {
        content: JSON.stringify({
          products: complete.map((p) => {
            const rows = p.variants.map((v) => v.item);
            const example = rows[0];
            // Free text can hold an amount; prices are only given by get_price.
            const details = example.details && !extractAmounts(example.details).length ? example.details.slice(0, 400) : null;
            return {
              product: p.product,
              options: optionsOf(p.variants),
              example: { name: example.name, details },
              link: example.link,
              photo_item_id: rows.find((i) => imagesOf(i).length)?.id ?? null,
              video_item_id: rows.find((i) => videosOf(i).length)?.id ?? null,
            };
          }),
          note: "No prices here. If the customer has not named the product and every option, ask for what is missing in one short question. Then call get_price.",
        }),
      };
    }
    if (name === "get_price") return { content: JSON.stringify(await getPrice(args, scope, state)) };
    if (name === "get_business_info") {
      state.charges.push(...chargesOf(profile));
      if (!profile) return { content: JSON.stringify({ note: "No business information has been set up. Say the team will confirm." }) };
      return {
        content: JSON.stringify({
          business_name: profile.businessName,
          phone: profile.phone,
          payment_methods: profile.paymentMethods,
          opening_hours: profile.openingHours,
          delivery_charge_inside_city: num(profile.deliveryChargeInside),
          delivery_charge_outside_city: num(profile.deliveryChargeOutside),
          delivery_zones: profile.deliveryZonesNote,
          delivery_policy: profile.deliveryPolicy,
          refund_policy: profile.refundPolicy,
          services: profile.servicesSummary,
        }),
      };
    }
    if (name === "save_customer_details") {
      const data: Prisma.SupportConversationUpdateInput = {};
      const phone = typeof args.phone === "string" ? args.phone.replace(/[^\d+]/g, "") : "";
      if (phone && /^\+?\d{6,15}$/.test(phone)) data.contactPhone = phone;
      if (typeof args.name === "string" && args.name.trim()) data.contactName = args.name.trim().slice(0, 120);
      if (typeof args.address === "string" && args.address.trim()) data.contactAddress = args.address.trim().slice(0, 500);
      if (!Object.keys(data).length) return { content: JSON.stringify({ saved: false, note: "Nothing valid to save." }), isError: true };
      if (!scope.sandbox && scope.conversationId) await prisma.supportConversation.update({ where: { id: scope.conversationId }, data });
      state.detailsSaved = true;
      return { content: JSON.stringify({ saved: true }) };
    }
    if (name === "handoff_to_human") {
      state.handoff = (typeof args.reason === "string" && args.reason.trim().slice(0, 200)) || "Customer needs a human";
      state.handoffCategory = isTicketReason(args.category) ? args.category : (state.handoffCategory ?? "HUMAN_REQUEST");
      return { content: JSON.stringify({ ok: true, instruction: "Tell the customer briefly that a team member will reply soon. Do not promise anything else." }) };
    }
    if (name === "send_product_images") {
      if (settings.photoPolicy === "NEVER_LINK") return { content: JSON.stringify({ sent: false, instruction: "Photos are not sent; share the product link instead." }) };
      const ids = (Array.isArray(args.item_ids) ? args.item_ids : []).filter((x): x is string => typeof x === "string").slice(0, settings.maxProductsPerReply);
      const items = await prisma.catalogItem.findMany({ where: { AND: [catalogScope(scope), { id: { in: ids } }] } });
      for (const i of items) for (const url of imagesOf(i)) if (state.images.length < 4 && !state.images.includes(url)) state.images.push(url);
      return { content: JSON.stringify({ queued: state.images.length, note: state.images.length ? "Photos will be sent after your text." : "These items have no photos." }) };
    }
    if (name === "send_product_video") {
      if (settings.photoPolicy === "NEVER_LINK") return { content: JSON.stringify({ sent: false, instruction: "Videos are not sent; share the product link instead." }) };
      const id = typeof args.item_id === "string" ? args.item_id : "";
      const item = await prisma.catalogItem.findFirst({ where: { AND: [catalogScope(scope), { id }] } });
      // One video per reply: they are large, and a customer rarely wants more at once.
      state.videos = item ? videosOf(item).slice(0, 1) : [];
      return { content: JSON.stringify({ queued: state.videos.length, note: state.videos.length ? "The video will be sent after your text." : "This item has no video." }) };
    }
    if (isOrderTool(name)) return await runOrderTool(name, args, scope, settings, profile, state);
    return { content: JSON.stringify({ error: "Unknown tool" }), isError: true };
  } catch (e) {
    console.error("[ai] tool failed", name, e instanceof Error ? e.message : e);
    return { content: JSON.stringify({ error: "Tool failed" }), isError: true };
  }
}
