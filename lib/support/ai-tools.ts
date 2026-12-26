import "server-only";
import type { BusinessProfile, CatalogItem, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AiToolDef } from "@/lib/ai/types";
import type { EffectiveAiSettings } from "@/lib/support/ai-config";
import { isOrderTool, orderToolDefs, runOrderTool } from "@/lib/support/ai-order-tools";
import type { LeadFieldDef } from "@/lib/support/orders";
import { rankCatalogItems } from "@/lib/support/catalog-search";
import { absoluteMediaUrl } from "@/lib/support/catalog-media-path";
import { isTicketReason, type TicketReason } from "@/lib/support/tickets";

/** What the tools are allowed to touch: one organization, one page/number, one conversation (spec §5.3). */
export type ToolScope = { organizationId: string; socialAccountId: string; conversationId: string | null; sandbox: boolean };

export type ToolState = {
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

export function newToolState(profile: BusinessProfile | null, leadFields: LeadFieldDef[]): ToolState {
  return { prices: [], charges: chargesOf(profile), images: [], videos: [], handoff: null, detailsSaved: false, leadFields, lead: {}, exact: [], orderConfirmation: null, orderId: null, handoffCategory: null, ticketCreated: false };
}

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
      description: "Search the business's products/services. The ONLY source of prices. Call it before mentioning any product, price or availability.",
      parameters: { type: "object", properties: { query: { type: "string", description: "Keywords from the customer's message (any language). Empty to list popular items." } }, required: ["query"] },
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
      parameters: { type: "object", properties: { item_ids: { type: "array", items: { type: "string" }, description: "Catalog item ids from search_catalog" } }, required: ["item_ids"] },
    });
    defs.push({
      name: "send_product_video",
      description: "Send the catalog video of one product to the customer after your text reply. Only when the customer asks for a video and search_catalog shows the item has one.",
      parameters: { type: "object", properties: { item_id: { type: "string", description: "Catalog item id from search_catalog" } }, required: ["item_id"] },
    });
  }
  return defs;
}

/** Runs one tool call. Returns JSON text for the model; never throws. */
export async function runTool(name: string, args: Record<string, unknown>, scope: ToolScope, settings: EffectiveAiSettings, profile: BusinessProfile | null, state: ToolState): Promise<{ content: string; isError?: boolean }> {
  try {
    if (name === "search_catalog") {
      const query = typeof args.query === "string" ? args.query : "";
      const all = await prisma.catalogItem.findMany({ where: catalogScope(scope), orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
      const items = rankCatalogItems(all, query).slice(0, Math.max(3, Math.min(10, settings.maxProductsPerReply * 2)));
      for (const i of items) {
        state.prices.push(Number(i.price));
        if (i.oldPrice != null) state.prices.push(Number(i.oldPrice));
      }
      if (!items.length) return { content: JSON.stringify({ items: [], note: "No matching item. Do not guess a product or a price: say the team will confirm and ask for their phone number." }) };
      return {
        content: JSON.stringify({
          currency: "BDT (৳)",
          items: items.map((i) => ({
            id: i.id,
            name: i.name,
            price: Number(i.price),
            old_price: num(i.oldPrice),
            details: i.details?.slice(0, 600) ?? null,
            stock_note: i.stockNote,
            link: i.link,
            photos: imagesOf(i).length,
            videos: videosOf(i).length,
          })),
        }),
      };
    }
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
