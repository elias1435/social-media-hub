// Post-generation price check (spec §5.3): every currency amount in an AI reply must come from this turn's
// tool results / business settings, otherwise the reply is replaced and a human takes over.

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

export function normalizeDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

const NUM = String.raw`(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;
const CUR = String.raw`(?:৳|tk\.?|taka|টাকা|টাকায়|bdt|rs\.?|/-)`;
const BEFORE = new RegExp(String.raw`${CUR}\s*${NUM}`, "gi");
const AFTER = new RegExp(String.raw`${NUM}\s*${CUR}`, "gi");

/** Currency amounts mentioned in a text (Bangla digits, commas, ৳ / tk / taka / টাকা / BDT / Rs / "500/-"). */
export function extractAmounts(text: string): number[] {
  const t = normalizeDigits(text);
  const out: number[] = [];
  for (const re of [BEFORE, AFTER]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
      const n = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(n)) out.push(n);
    }
  }
  return [...new Set(out)];
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Expands verified amounts with the combinations a reply may legitimately state:
 * quantities 1–5 of a price, and price × qty + a delivery charge.
 */
export function expandAllowed(prices: number[], charges: number[]): Set<number> {
  const allowed = new Set<number>([0]);
  for (const c of charges) allowed.add(round(c));
  for (const p of prices) {
    for (let q = 1; q <= 5; q++) {
      allowed.add(round(p * q));
      for (const c of charges) allowed.add(round(p * q + c));
    }
  }
  // Differences between price and old price ("save 200 tk").
  for (const a of prices) for (const b of prices) if (a > b) allowed.add(round(a - b));
  return allowed;
}

export function unverifiedAmounts(text: string, allowed: Set<number>): number[] {
  return extractAmounts(text).filter((n) => !allowed.has(round(n)));
}
