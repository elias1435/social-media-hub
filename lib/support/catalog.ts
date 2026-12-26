import "server-only";
import { Prisma } from "@prisma/client";
import { isUploadedMediaPath } from "@/lib/support/catalog-media-path";
import { moneyOrNull, textOrNull } from "@/lib/support/ai-scope";

export const MAX_CATALOG_ITEMS = 2000;
export const MAX_VIDEOS = 2;

export function validImageUrls(raw: unknown): string[] | false {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[\s|]+/) : [];
  const urls = list.map((u) => (typeof u === "string" ? u.trim() : "")).filter(Boolean);
  if (urls.length > 4) return false;
  for (const u of urls) {
    if (isUploadedMediaPath(u, "image")) continue;
    try {
      const x = new URL(u);
      if (x.protocol !== "https:" || x.username || x.password) return false;
    } catch {
      return false;
    }
  }
  return urls;
}

/** Videos are uploads only: a page link (YouTube, Facebook) cannot be sent as a chat video. */
export function validVideoPaths(raw: unknown): string[] | false {
  const list = (Array.isArray(raw) ? raw : []).filter((u): u is string => typeof u === "string" && Boolean(u));
  return list.length <= MAX_VIDEOS && list.every((u) => isUploadedMediaPath(u, "video")) ? list : false;
}

/** Validates one catalog item from the form or a CSV row. Returns data or an error message. */
export function parseCatalogInput(b: Record<string, unknown>, partial = false): { data: Prisma.CatalogItemUncheckedUpdateInput } | { error: string } {
  const data: Prisma.CatalogItemUncheckedUpdateInput = {};
  if (!partial || "name" in b) {
    const name = textOrNull(b.name, 190);
    if (!name) return { error: "Name is required" };
    data.name = name;
  }
  if (!partial || "price" in b) {
    const price = moneyOrNull(b.price);
    if (price === null || price === false) return { error: "Price must be a number" };
    data.price = new Prisma.Decimal(price);
  }
  if ("oldPrice" in b) {
    const v = moneyOrNull(b.oldPrice);
    if (v === false) return { error: "Old price must be a number" };
    data.oldPrice = v == null ? null : new Prisma.Decimal(v);
  }
  if ("details" in b) data.details = textOrNull(b.details, 5000);
  if ("link" in b) {
    const link = textOrNull(b.link, 1000);
    if (link && !/^https?:\/\//i.test(link)) return { error: "Link must start with https://" };
    data.link = link;
  }
  if ("stockNote" in b) data.stockNote = textOrNull(b.stockNote, 190);
  if ("images" in b) {
    const imgs = validImageUrls(b.images);
    if (imgs === false) return { error: "Up to 4 photos: uploads, or links starting with https://" };
    data.images = imgs.length ? imgs : Prisma.DbNull;
  }
  if ("videos" in b) {
    const vids = validVideoPaths(b.videos);
    if (vids === false) return { error: `Up to ${MAX_VIDEOS} uploaded videos` };
    data.videos = vids.length ? vids : Prisma.DbNull;
  }
  if ("active" in b) data.active = b.active !== false && b.active !== "false" && b.active !== "0" && b.active !== "no";
  if ("sortOrder" in b && b.sortOrder !== "" && b.sortOrder != null) {
    const n = Number(b.sortOrder);
    if (!Number.isInteger(n)) return { error: "Sort order must be a whole number" };
    data.sortOrder = n;
  }
  return { data };
}

/** Small RFC-4180 CSV parser (quotes, escaped quotes, commas/newlines in quotes). No dependency needed. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

const HEADER_ALIASES: Record<string, string> = {
  name: "name", product: "name", title: "name", service: "name",
  price: "price", "sale price": "price",
  "old price": "oldPrice", oldprice: "oldPrice", "regular price": "oldPrice", "compare at price": "oldPrice",
  details: "details", description: "details",
  images: "images", image: "images", photos: "images", "image urls": "images",
  link: "link", url: "link",
  stock: "stockNote", "stock note": "stockNote", stocknote: "stockNote",
  active: "active", "sort order": "sortOrder", sortorder: "sortOrder",
};

export function csvToRecords(text: string): { records: Record<string, string>[]; unknownHeaders: string[] } {
  const rows = parseCsv(text);
  if (!rows.length) return { records: [], unknownHeaders: [] };
  const headers = rows[0].map((h) => HEADER_ALIASES[h.trim().toLowerCase()] ?? "");
  const unknownHeaders = rows[0].filter((_, i) => !headers[i]).map((h) => h.trim()).filter(Boolean);
  const records = rows.slice(1).map((r) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (h) rec[h] = (r[i] ?? "").trim();
    });
    return rec;
  });
  return { records, unknownHeaders };
}

export function serializeItem(i: { id: string; socialAccountId: string | null; name: string; price: unknown; oldPrice: unknown; details: string | null; images: unknown; videos: unknown; link: string | null; stockNote: string | null; active: boolean; sortOrder: number; updatedAt: Date }) {
  return {
    id: i.id,
    socialAccountId: i.socialAccountId,
    name: i.name,
    price: Number(i.price),
    oldPrice: i.oldPrice == null ? null : Number(i.oldPrice),
    details: i.details,
    images: Array.isArray(i.images) ? (i.images as string[]) : [],
    videos: Array.isArray(i.videos) ? (i.videos as string[]) : [],
    link: i.link,
    stockNote: i.stockNote,
    active: i.active,
    sortOrder: i.sortOrder,
    updatedAt: i.updatedAt.toISOString(),
  };
}
