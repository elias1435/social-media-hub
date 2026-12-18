import "server-only";
import { decryptToken, encryptToken } from "@/lib/meta-connection";
import type { AiProviderKind } from "@/lib/ai/types";

/** Encrypts an API key with SOCIAL_TOKEN_ENCRYPTION_KEY. Returns the ciphertext and the last 4 characters for display. */
export function sealApiKey(key: string) {
  const clean = key.trim();
  return { apiKeyCiphertext: encryptToken(clean), apiKeyLast4: clean.slice(-4) };
}

export function openApiKey(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null;
  try {
    return decryptToken(ciphertext);
  } catch {
    // Encryption key changed since the key was saved: treat as missing so the admin re-enters it.
    return null;
  }
}

/** Optional env fallbacks (UI-stored keys always win). */
export function envApiKey(kind: AiProviderKind): string | null {
  const v = kind === "gemini" ? process.env.GEMINI_API_KEY : kind === "openai" ? process.env.OPENAI_API_KEY : kind === "anthropic" ? process.env.ANTHROPIC_API_KEY : undefined;
  return v?.trim() || null;
}

export function maskLast4(last4: string | null | undefined) {
  return last4 ? "••••" + last4 : null;
}
