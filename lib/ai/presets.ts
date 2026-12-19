// Provider presets for the admin page (safe to import in client components: no secrets, no model names).
import type { AiProviderKind, AiTask } from "@/lib/ai/types";

export type ProviderPreset = { id: string; kind: AiProviderKind; label: string; baseUrl: string | null; keyHint: string; docs: string };

export const PROVIDER_PRESETS: ProviderPreset[] = [
  { id: "gemini", kind: "gemini", label: "Google Gemini", baseUrl: null, keyHint: "Gemini API key from Google AI Studio", docs: "https://aistudio.google.com/apikey" },
  { id: "openai", kind: "openai", label: "OpenAI", baseUrl: null, keyHint: "OpenAI API key", docs: "https://platform.openai.com/api-keys" },
  { id: "anthropic", kind: "anthropic", label: "Anthropic Claude", baseUrl: null, keyHint: "Anthropic API key from the Claude Console", docs: "https://platform.claude.com/settings/keys" },
  { id: "deepseek", kind: "openai_compatible", label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", keyHint: "DeepSeek API key", docs: "https://platform.deepseek.com/api_keys" },
  { id: "groq", kind: "openai_compatible", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", keyHint: "Groq API key", docs: "https://console.groq.com/keys" },
  { id: "openrouter", kind: "openai_compatible", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", keyHint: "OpenRouter API key", docs: "https://openrouter.ai/keys" },
  { id: "mistral", kind: "openai_compatible", label: "Mistral", baseUrl: "https://api.mistral.ai/v1", keyHint: "Mistral API key", docs: "https://console.mistral.ai/api-keys" },
  { id: "custom", kind: "openai_compatible", label: "Custom OpenAI-compatible", baseUrl: "", keyHint: "API key for your endpoint", docs: "" },
];

export const TASK_LABELS: Record<AiTask, { label: string; hint: string }> = {
  chat_reply: { label: "Customer replies", hint: "Must support tool (function) calling." },
  cheap_tasks: { label: "Cheap tasks", hint: "Summaries, tagging, knowledge suggestions." },
  vision: { label: "Vision", hint: "Customer photos and screenshots. Needs an image-capable model." },
  voice: { label: "Voice", hint: "Phase 6 (calls). Not used yet." },
};

export const KIND_LABELS: Record<AiProviderKind, string> = {
  gemini: "Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic",
  openai_compatible: "OpenAI-compatible",
};
