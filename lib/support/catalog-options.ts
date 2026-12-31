import { normalizeDigits } from "@/lib/ai/guardrails";

// The catalog holds one row per size/color, e.g. "Geo Bag 20x24 inch, 300 GSM". This file reads those names back as
// one product with options, so the AI can ask which one the customer wants instead of listing every price.

const COLORS: Record<string, string[]> = {
  red: ["lal", "laal", "লাল"],
  green: ["sobuj", "shobuj", "sabuj", "সবুজ"],
  black: ["kalo", "kala", "কালো"],
  white: ["sada", "shada", "সাদা"],
  blue: ["nil", "neel", "নীল"],
  yellow: ["holud", "halud", "হলুদ"],
  gray: ["grey", "chai", "ধূসর", "ছাই", "গ্রে"],
  grey: ["gray", "chai", "ধূসর", "ছাই", "গ্রে"],
  brown: ["badami", "বাদামি", "বাদামী"],
  pink: ["golapi", "গোলাপি", "গোলাপী"],
  purple: ["beguni", "বেগুনি", "বেগুনী"],
  maroon: ["মেরুন"],
  navy: ["নেভি"],
};
const WORD = String.raw`(?:(?:light|dark|deep)\s+)?(?:${Object.keys(COLORS).join("|")})|xs|s|m|l|xl|xxl|xxxl|small|medium|large`;
const TRAILING_OPTION = new RegExp(String.raw`\s+((?:${WORD})(?:(?:\s+or\s+|\s+and\s+|\s+|-|/)(?:${WORD}))*)$`, "i");

type Named = { id: string; name: string };
export type Variant<T extends Named> = { item: T; parts: string[] };
export type Product<T extends Named> = { product: string; variants: Variant<T>[] };

const isNumber = (t: string) => /^\d/.test(t);

function tokens(text: string): string[] {
  // "20x24", "20 X 24" and "20*24" are the same size.
  return (normalizeDigits(text.toLowerCase()).match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? []).filter((t) => t !== "x");
}

function hasRun(all: string[], run: string[]): boolean {
  return run.length > 0 && all.some((_, i) => run.every((t, j) => all[i + j] === t));
}

const key = (text: string) => tokens(text).join(" ");

/** "Grow Bag 1 Gallon (7x6 inch), 300 GSM (গ্রো ব্যাগ)" → product "Grow Bag", parts ["1 Gallon (7x6 inch)", "300 GSM"]. */
export function splitName(name: string): { product: string; parts: string[] } {
  const clean = name
    .replace(/\s*\([^)]*[\u0980-\u09E5][^)]*\)/g, "") // the Bangla name in brackets
    .replace(/\s+[–—-]\s*per\s.+$/i, "") // the unit, still visible in the full name
    .trim();
  const segments = clean.split(/\s*,\s*|\s+[–—-]\s+/).filter(Boolean);
  let product = segments[0] ?? name.trim();
  const parts = segments.slice(1);
  const cut = product.search(/\s+\(?\S*[\d০-৯]|\s+\(/);
  if (cut > 0) {
    parts.unshift(product.slice(cut).trim());
    product = product.slice(0, cut);
  }
  const option = TRAILING_OPTION.exec(product);
  if (option) {
    parts.unshift(option[1]);
    product = product.slice(0, option.index);
  }
  return { product: product.trim(), parts };
}

/** Groups rows into products. Keeps the order of the input (best match first). */
export function groupProducts<T extends Named>(items: T[]): Product<T>[] {
  const groups = new Map<string, Product<T>>();
  for (const item of items) {
    const { product, parts } = splitName(item.name);
    const k = key(product) || item.name;
    const group = groups.get(k) ?? { product, variants: [] };
    group.variants.push({ item, parts });
    groups.set(k, group);
  }
  return [...groups.values()];
}

/** Ways to say one part: "7 Gallon (14x10 inch)" can be named as a whole, as "7 Gallon" or as "14x10 inch". */
function aliases(part: string): string[][] {
  return [part, part.replace(/\([^)]*\)/g, " "), ...[...part.matchAll(/\(([^)]*)\)/g)].map((m) => m[1])].map(tokens).filter((t) => t.length);
}

const isColor = (part: string) => tokens(part).some((t) => t in COLORS);

/** What a part describes: "color", or its unit words ("gsm", "gallon", "inch gap"), so 300 GSM and 400 GSM share a list. */
function kindOf(part: string): string {
  if (isColor(part)) return "color";
  const words = tokens(part.replace(/\([^)]*\)/g, " "));
  if (!words.some(isNumber)) return "type";
  return words.filter((t) => !isNumber(t)).join(" ") || "size";
}

/** The choices that differ between these variants, e.g. { inch: ["20x24 inch", …], gsm: ["200 GSM", …] }. */
export function optionsOf(variants: Variant<Named>[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const part of new Set(variants.flatMap((v) => v.parts))) {
    if (variants.every((v) => v.parts.includes(part))) continue;
    (out[kindOf(part)] ??= []).push(part);
  }
  return out;
}

/**
 * Keeps the variants that fit every choice. An exact value wins over a partial one ("Green" is not "Light Green").
 * Choices that fit nothing are returned in `unknown`.
 */
export function narrow<T extends Named>(variants: Variant<T>[], choices: string[]): { variants: Variant<T>[]; unknown: string[] } {
  let left = variants;
  const unknown: string[] = [];
  for (const choice of choices) {
    const want = tokens(choice);
    if (!want.length) continue;
    const named = left.filter((v) => key(v.item.name) === want.join(" "));
    const exact = left.filter((v) => v.parts.some((p) => aliases(p).some((a) => a.join(" ") === want.join(" "))));
    const partial = left.filter((v) => v.parts.some((p) => aliases(p).some((a) => hasRun(a, want))));
    const next = [named, exact, partial].find((l) => l.length);
    if (next) left = next;
    else unknown.push(choice);
  }
  return { variants: left, unknown };
}

function mentions(text: string, part: string): boolean {
  const said = tokens(text);
  if (isColor(part)) return tokens(part).some((t) => t in COLORS && [t, ...COLORS[t]].some((w) => said.includes(w)));
  const numbers = said.filter(isNumber);
  return aliases(part).some((a) => (a.some(isNumber) ? hasRun(numbers, a.filter(isNumber)) : hasRun(said, a)));
}

export type ChatLine = { from: "customer" | "us"; text: string };

/**
 * The options of `picked` that nobody has confirmed in the chat, so the AI is guessing. An option counts as confirmed
 * when the customer named it, or when we named that one option (not a list to choose from) and the customer went on.
 * Words that are neither a number nor a known color are not checked: the customer may use another language.
 */
export function unconfirmed(all: Variant<Named>[], picked: Variant<Named>, choices: string[], chat: ChatLine[]): string[] {
  const options = optionsOf(all);
  return picked.parts.filter((part) => {
    const values = Object.values(options).find((l) => l.includes(part));
    if (!values) return false; // the same for every variant
    if (!isColor(part) && !tokens(part).some(isNumber)) return false;
    // Not chosen by the AI: it is the only value left once the other choices are made.
    if (!choices.some((c) => narrow([{ item: picked.item, parts: [part] }], [c]).unknown.length === 0)) return false;
    return !chat.some((line) => mentions(line.text, part) && (line.from === "customer" || values.filter((v) => mentions(line.text, v)).length === 1));
  });
}
