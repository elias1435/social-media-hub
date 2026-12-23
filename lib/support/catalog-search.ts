import { normalizeDigits } from "@/lib/ai/guardrails";

// Ranks catalog items for the AI's search_catalog tool. Shops sell one product in many sizes, each with its own
// price, so the best match has to come first: only a few results are shown to the model.

const MAX_WORDS = 12;

/**
 * Splits text into words and numbers: "20x24 300gsm" → 20, 24, 300, gsm. Bangla vowel signs stay inside the word,
 * Bangla digits become 0–9, and single letters are dropped (single digits such as "5 gallon" are kept).
 */
export function catalogTokens(text: string): string[] {
  const found = normalizeDigits(text.toLowerCase()).match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? [];
  return found.filter((t) => isNumber(t) || t.length >= 2);
}

const isNumber = (t: string) => /^\d/.test(t);

function scoreText(words: string[], tokens: string[], exact: number, partial: number): number {
  let score = 0;
  for (const w of new Set(words)) {
    if (tokens.includes(w)) score += exact;
    // Numbers must match as a whole: "10 gallon" is not "100 gallon".
    else if (!isNumber(w) && tokens.some((t) => !isNumber(t) && t.includes(w))) score += partial;
  }
  return score;
}

/** Neighbours that include a number ("10 gallon", "20x24", "300 gsm") say which size is meant, so they count extra. */
function sizeMatches(words: string[], tokens: string[]): number {
  let hits = 0;
  for (let i = 0; i + 1 < words.length; i++) {
    if (!isNumber(words[i])) continue;
    if (tokens.some((t, j) => t === words[i] && tokens[j + 1] === words[i + 1])) hits++;
  }
  return hits;
}

/** Items that match at least one word, best match first. Ties keep the order of the input. */
export function rankCatalogItems<T extends { name: string; details: string | null }>(items: T[], query: string): T[] {
  const words = catalogTokens(query).slice(0, MAX_WORDS);
  if (!words.length) return items;
  return items
    .map((item) => {
      const name = catalogTokens(item.name);
      const details = catalogTokens(item.details ?? "");
      const score = scoreText(words, name, 4, 3) + scoreText(words, details, 1, 1);
      return { item, score: score && score + 4 * Math.max(sizeMatches(words, name), sizeMatches(words, details)) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
}
