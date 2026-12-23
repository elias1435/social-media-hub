import "server-only";
import { readProviderError, type AiAdapter, type AiMessage, type AiResponse, type AiToolCall, type ProviderConfig } from "@/lib/ai/types";

/* eslint-disable @typescript-eslint/no-explicit-any -- provider JSON is checked field by field. */

export const OPENAI_BASE_URL = "https://api.openai.com/v1";

function base(cfg: { kind: string; baseUrl?: string | null }) {
  return (cfg.baseUrl || OPENAI_BASE_URL).replace(/\/+$/, "");
}

function toMessages(system: string, messages: AiMessage[]) {
  const out: any[] = [{ role: "system", content: system }];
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
                    ? { type: "file", file: { filename: p.name, file_data: `data:${p.mime};base64,${p.data}` } }
                    : { type: "image_url", image_url: { url: `data:${p.mime};base64,${p.data}` } },
              ),
      });
    } else if (m.role === "assistant") {
      const msg: any = { role: "assistant", content: m.text ?? "" };
      if (m.toolCalls?.length) msg.tool_calls = m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } }));
      out.push(msg);
    } else {
      for (const r of m.results) out.push({ role: "tool", tool_call_id: r.id, content: r.content });
    }
  }
  return out;
}

/** OpenAI Chat Completions, also used for DeepSeek, Groq, OpenRouter, Mistral and custom OpenAI-compatible endpoints. */
export const openAiCompatibleAdapter: AiAdapter = {
  async chat(cfg: ProviderConfig, req, signal): Promise<AiResponse> {
    const body: any = { model: cfg.model, messages: toMessages(req.system, req.messages) };
    // OpenAI's newer models only accept max_completion_tokens; most compatible providers still expect max_tokens.
    if (req.maxTokens) body[cfg.kind === "openai" ? "max_completion_tokens" : "max_tokens"] = req.maxTokens;
    if (req.tools?.length) body.tools = req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
    const res = await fetch(`${base(cfg)}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal,
    });
    if (!res.ok) throw await readProviderError(res, cfg.kind === "openai" ? "OpenAI" : "Provider");
    const data = await res.json();
    const choice = data?.choices?.[0];
    const message = choice?.message ?? {};
    const toolCalls: AiToolCall[] = (message.tool_calls ?? [])
      .filter((c: any) => c?.function?.name)
      .map((c: any, i: number) => {
        let args: Record<string, unknown> = {};
        try {
          args = typeof c.function.arguments === "string" ? JSON.parse(c.function.arguments || "{}") : c.function.arguments ?? {};
        } catch {
          args = {};
        }
        return { id: String(c.id ?? `call_${i}`), name: String(c.function.name), args };
      });
    const text = typeof message.content === "string" ? message.content : "";
    const finish = String(choice?.finish_reason ?? "stop");
    return {
      text,
      toolCalls,
      raw: { kind: cfg.kind, content: null },
      inputTokens: Number(data?.usage?.prompt_tokens ?? 0),
      outputTokens: Number(data?.usage?.completion_tokens ?? 0),
      stopReason: toolCalls.length ? "tool_use" : finish === "length" ? "max_tokens" : finish === "content_filter" ? "refusal" : "end",
    };
  },

  async listModels(cfg, signal) {
    const res = await fetch(`${base(cfg)}/models`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, cache: "no-store", signal });
    if (!res.ok) throw await readProviderError(res, "Models");
    const data = await res.json();
    return (Array.isArray(data?.data) ? data.data : []).map((m: any) => String(m?.id ?? "")).filter(Boolean).sort();
  },
};
