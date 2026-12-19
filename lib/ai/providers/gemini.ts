import "server-only";
import { readProviderError, type AiAdapter, type AiJsonSchema, type AiMessage, type AiResponse, type AiToolCall, type ProviderConfig } from "@/lib/ai/types";

/* eslint-disable @typescript-eslint/no-explicit-any -- provider JSON is checked field by field. */

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
// Documented placeholder for function calls Gemini did not generate itself (e.g. after a provider fallback).
const FOREIGN_SIGNATURE = "skip_thought_signature_validator";

function base(cfg: { baseUrl?: string | null }) {
  return (cfg.baseUrl || GEMINI_BASE_URL).replace(/\/+$/, "");
}

function schema(s: AiJsonSchema): any {
  const out: any = { type: s.type.toUpperCase() };
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = s.enum;
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, schema(v)]));
  if (s.required?.length) out.required = s.required;
  if (s.items) out.items = schema(s.items);
  return out;
}

function toContents(messages: AiMessage[]) {
  const out: any[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      const parts = typeof m.content === "string" ? [{ text: m.content }] : m.content.map((p) => (p.type === "text" ? { text: p.text } : { inlineData: { mimeType: p.mime, data: p.data } }));
      out.push({ role: "user", parts });
    } else if (m.role === "assistant") {
      // Replay Gemini's own parts unchanged so thought signatures stay attached to their function calls.
      if (m.raw?.kind === "gemini" && Array.isArray(m.raw.content)) {
        out.push({ role: "model", parts: m.raw.content });
        continue;
      }
      const parts: any[] = [];
      if (m.text) parts.push({ text: m.text });
      (m.toolCalls ?? []).forEach((c, i) => parts.push({ functionCall: { name: c.name, args: c.args }, ...(i === 0 ? { thoughtSignature: FOREIGN_SIGNATURE } : {}) }));
      out.push({ role: "model", parts: parts.length ? parts : [{ text: "…" }] });
    } else {
      out.push({
        role: "user",
        parts: m.results.map((r) => {
          let response: any;
          try {
            response = JSON.parse(r.content);
            if (!response || typeof response !== "object" || Array.isArray(response)) response = { result: response };
          } catch {
            response = { result: r.content };
          }
          if (r.isError) response = { error: response };
          return { functionResponse: { name: r.name, response } };
        }),
      });
    }
  }
  return out;
}

/** Google Gemini API (generateContent) over fetch. */
export const geminiAdapter: AiAdapter = {
  async chat(cfg: ProviderConfig, req, signal): Promise<AiResponse> {
    const body: any = { systemInstruction: { parts: [{ text: req.system }] }, contents: toContents(req.messages) };
    if (req.maxTokens) body.generationConfig = { maxOutputTokens: req.maxTokens };
    if (req.tools?.length) body.tools = [{ functionDeclarations: req.tools.map((t) => ({ name: t.name, description: t.description, parameters: schema(t.parameters) })) }];
    const model = cfg.model.replace(/^models\//, "");
    const res = await fetch(`${base(cfg)}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": cfg.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal,
    });
    if (!res.ok) throw await readProviderError(res, "Gemini");
    const data = await res.json();
    const candidate = data?.candidates?.[0];
    const parts: any[] = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    const toolCalls: AiToolCall[] = parts
      .filter((p) => p?.functionCall?.name)
      .map((p, i) => ({ id: String(p.functionCall.id ?? `gemini_${i}_${p.functionCall.name}`), name: String(p.functionCall.name), args: p.functionCall.args ?? {} }));
    const text = parts.filter((p) => typeof p?.text === "string" && !p.thought).map((p) => p.text).join("");
    const finish = String(candidate?.finishReason ?? (data?.promptFeedback?.blockReason ? "SAFETY" : "STOP"));
    return {
      text,
      toolCalls,
      raw: { kind: "gemini", content: parts },
      inputTokens: Number(data?.usageMetadata?.promptTokenCount ?? 0),
      outputTokens: Number(data?.usageMetadata?.candidatesTokenCount ?? 0) + Number(data?.usageMetadata?.thoughtsTokenCount ?? 0),
      stopReason: toolCalls.length ? "tool_use" : finish === "MAX_TOKENS" ? "max_tokens" : finish === "SAFETY" || finish === "PROHIBITED_CONTENT" ? "refusal" : "end",
    };
  },

  async listModels(cfg, signal) {
    const res = await fetch(`${base(cfg)}/models?pageSize=200`, { headers: { "x-goog-api-key": cfg.apiKey }, cache: "no-store", signal });
    if (!res.ok) throw await readProviderError(res, "Models");
    const data = await res.json();
    return (Array.isArray(data?.models) ? data.models : [])
      .filter((m: any) => !Array.isArray(m?.supportedGenerationMethods) || m.supportedGenerationMethods.includes("generateContent"))
      .map((m: any) => String(m?.name ?? "").replace(/^models\//, ""))
      .filter(Boolean);
  },
};
