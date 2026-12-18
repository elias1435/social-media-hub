// Detects the customer's script so the AI replies in Bangla, Banglish or English (brief §4.2 guardrails).

export type ReplyLanguage = "bangla" | "banglish" | "english";

const BANGLISH = /\b(ami|apni|apnar|amar|tumi|koto|dam|daam|ache|achhe|nai|kemon|vai|bhai|apu|taka|chai|lagbe|hobe|korte|korben|din|den|dibo|diben|jabe|kivabe|kothay|kobe|ki|na|hae|haa|ji|accha|thik|ase|nibo|niben|pathan|pathiye|order|delivery)\b/gi;

export function detectLanguage(text: string): ReplyLanguage {
  const bengaliChars = (text.match(/[\u0980-\u09FF]/g) ?? []).length;
  const latinChars = (text.match(/[A-Za-z]/g) ?? []).length;
  if (bengaliChars > 0 && bengaliChars >= latinChars / 3) return "bangla";
  const words = text.split(/\s+/).filter(Boolean).length || 1;
  const hits = (text.match(BANGLISH) ?? []).filter((w) => !/^(order|delivery|na|ki)$/i.test(w)).length;
  return hits >= 1 && hits / words >= 0.15 ? "banglish" : "english";
}

export const LANGUAGE_INSTRUCTION: Record<ReplyLanguage, string> = {
  bangla: "The customer writes in Bangla (Bengali script). Reply in natural Bangla using Bengali script.",
  banglish: "The customer writes Banglish (Bangla in English letters). Reply in the same casual Banglish style, in English letters.",
  english: "Reply in English, unless the customer clearly switches language.",
};

export const SAFE_PRICE_MESSAGE: Record<ReplyLanguage, string> = {
  bangla: "ধন্যবাদ! দামের বিষয়টি আমাদের টিম নিশ্চিত করে খুব শীঘ্রই আপনাকে জানাবে। আপনার ফোন নম্বরটি দিলে আমরা যোগাযোগ করতে পারব।",
  banglish: "Thank you! Price ta amader team confirm kore khub taratari apnake janabe. Apnar phone number ta dile amra jogajog korte parbo.",
  english: "Thank you! Our team will confirm the price and get back to you shortly. Could you share your phone number so we can reach you?",
};

export const HANDOFF_MESSAGE: Record<ReplyLanguage, string> = {
  bangla: "ধন্যবাদ! আমাদের টিমের একজন সদস্য খুব শীঘ্রই আপনাকে উত্তর দেবেন।",
  banglish: "Thank you! Amader team er ekjon khub taratari apnake reply dibe.",
  english: "Thank you! A member of our team will reply to you shortly.",
};
