import "server-only";
import { readProviderError, type AiAdapter, type AiMessage, type AiResponse, type AiToolCall, type ProviderConfig } from "@/lib/ai/types";

/* eslint-disable @typescript-eslint/no-explicit-any -- provider JSON is checked field by field. */

const ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";
const VERSION = "2023-06-01";

function base(cfg: { baseUrl?: string | null }) {
  return (cfg.baseUrl || ANTHROPIC_BASE_URL).replace(/\/+$/, "");
}

function headers(apiKey: string) {
  return { "x-api-key": apiKey, "anthropic-version": VERSION, "content-type": "application/json" };
}

function toMessages(messages: AiMessage[]) {
  const out: any[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      out.push({
        role: "user",
        content:
          typeof m.content === "string"
            ? m.content
            : m.content.map((p) =>
                p.type === "text"
                  ? { type: "text", text: p.text }
                  : p.type === "document"
                    ? { type: "document", source: { type: "base64", media_type: p.mime, data: p.data } }
                    : { type: "image", source: { type: "base64", media_type: p.mime, data: p.data } },
              ),
      });
    } else if (m.role === "assistant") {
      // Replay Claude's own content blocks unchanged (thinking blocks must be passed back as received).
      if (m.raw?.kind === "anthropic" && Array.isArray(m.raw.content)) {
        out.push({ role: "assistant", content: m.raw.content });
        continue;
      }
      const content: any[] = [];
      if (m.text) content.push({ type: "text", text: m.text });
      for (const c of m.toolCalls ?? []) content.push({ type: "tool_use", id: c.id, name: c.name, input: c.args });
      out.push({ role: "assistant", content: content.length ? content : [{ type: "text", text: "…" }] });
    } else {
      out.push({ role: "user", content: m.results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })) });
    }
  }
  return out;
}

/** Anthropic Messages API over fetch (no SDK, per the brief's "prefer fetch"). */
export const anthropicAdapter: AiAdapter = {
  async chat(cfg: ProviderConfig, req, signal): Promise<AiResponse> {
    const body: any = { model: cfg.model, max_tokens: req.maxTokens ?? 2048, system: req.system, messages: toMessages(req.messages) };
    if (req.tools?.length) body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
    const res = await fetch(`${base(cfg)}/messages`, { method: "POST", headers: headers(cfg.apiKey), body: JSON.stringify(body), cache: "no-store", signal });
    if (!res.ok) throw await readProviderError(res, "Anthropic");
    const data = await res.json();
    const blocks: any[] = Array.isArray(data?.content) ? data.content : [];
    const toolCalls: AiToolCall[] = blocks
      .filter((b) => b?.type === "tool_use")
      .map((b) => ({ id: String(b.id), name: String(b.name), args: b.input && typeof b.input === "object" ? b.input : {} }));
    const text = blocks.filter((b) => b?.type === "text").map((b) => String(b.text ?? "")).join("");
    const stop = String(data?.stop_reason ?? "end_turn");
    return {
      text,
      toolCalls,
      raw: { kind: "anthropic", content: blocks },
      inputTokens: Number(data?.usage?.input_tokens ?? 0) + Number(data?.usage?.cache_read_input_tokens ?? 0) + Number(data?.usage?.cache_creation_input_tokens ?? 0),
      outputTokens: Number(data?.usage?.output_tokens ?? 0),
      stopReason: stop === "tool_use" ? "tool_use" : stop === "max_tokens" ? "max_tokens" : stop === "refusal" ? "refusal" : "end",
    };
  },

  async listModels(cfg, signal) {
    const res = await fetch(`${base(cfg)}/models?limit=100`, { headers: headers(cfg.apiKey), cache: "no-store", signal });
    if (!res.ok) throw await readProviderError(res, "Models");
    const data = await res.json();
    return (Array.isArray(data?.data) ? data.data : []).map((m: any) => String(m?.id ?? "")).filter(Boolean);
  },
};
