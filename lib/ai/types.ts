// Provider-agnostic types for the AI module (spec §2, brief §4.2a).

export type AiProviderKind = "gemini" | "openai" | "anthropic" | "openai_compatible";
export type AiTask = "chat_reply" | "cheap_tasks" | "vision" | "voice";
export const AI_TASKS: AiTask[] = ["chat_reply", "cheap_tasks", "vision", "voice"];

/** JSON-schema subset that every provider accepts (object/string/number/integer/boolean/array, description, enum). */
export type AiJsonSchema = {
  type: "object" | "string" | "number" | "integer" | "boolean" | "array";
  description?: string;
  enum?: string[];
  properties?: Record<string, AiJsonSchema>;
  required?: string[];
  items?: AiJsonSchema;
};

export type AiToolDef = { name: string; description: string; parameters: AiJsonSchema };

export type AiContentPart =
  | { type: "text"; text: string }
  | { type: "image"; mime: string; data: string /* base64 */ }
  /** A PDF the owner attached in the trainer (Phase 3). */
  | { type: "document"; mime: "application/pdf"; data: string /* base64 */; name: string };

export type AiToolCall = { id: string; name: string; args: Record<string, unknown> };

/** Provider-native assistant content, replayed verbatim to the same provider kind (thinking blocks, Gemini thought signatures). */
export type AiRawAssistant = { kind: AiProviderKind; content: unknown };

export type AiMessage =
  | { role: "user"; content: string | AiContentPart[] }
  | { role: "assistant"; text?: string; toolCalls?: AiToolCall[]; raw?: AiRawAssistant }
  | { role: "tool"; results: { id: string; name: string; content: string; isError?: boolean }[] };

export type AiRequest = {
  system: string;
  messages: AiMessage[];
  tools?: AiToolDef[];
  maxTokens?: number;
};

export type AiResponse = {
  text: string;
  toolCalls: AiToolCall[];
  raw: AiRawAssistant;
  inputTokens: number;
  outputTokens: number;
  /** "end" | "tool_use" | "max_tokens" | "refusal" | provider value */
  stopReason: string;
};

export type ProviderConfig = { kind: AiProviderKind; apiKey: string; baseUrl?: string | null; model: string };

export interface AiAdapter {
  chat(cfg: ProviderConfig, req: AiRequest, signal: AbortSignal): Promise<AiResponse>;
  listModels(cfg: Omit<ProviderConfig, "model">, signal: AbortSignal): Promise<string[]>;
}

/** An error from the provider. `retryable` = timeout / 429 / 5xx. Never contains the API key. */
export class AiProviderError extends Error {
  constructor(message: string, public status: number | null = null, public retryable = true) {
    super(message);
  }
}

export async function readProviderError(res: Response, label: string): Promise<AiProviderError> {
  const body = await res.json().catch(() => null);
  const detail = body?.error?.message ?? body?.message ?? body?.error ?? res.statusText;
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  return new AiProviderError(`${label} ${res.status}: ${text.slice(0, 300)}`, res.status, res.status === 429 || res.status >= 500);
}

export function textOf(content: string | AiContentPart[]): string {
  return typeof content === "string" ? content : content.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("\n");
}
