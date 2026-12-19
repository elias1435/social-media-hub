"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, KeyRound, Loader2, Plus, RefreshCw, Trash2, XCircle, Zap } from "lucide-react";
import { KIND_LABELS, PROVIDER_PRESETS, TASK_LABELS } from "@/lib/ai/presets";
import type { AiTask } from "@/lib/ai/types";

type Provider = {
  id: string;
  kind: string;
  label: string;
  baseUrl: string | null;
  keyMask: string | null;
  hasKey: boolean;
  defaultModel: string | null;
  inputPricePer1M: number | null;
  outputPricePer1M: number | null;
  enabled: boolean;
  priority: number;
  lastTestOk: boolean | null;
  lastTestAt: string | null;
  lastTestLatencyMs: number | null;
  lastTestError: string | null;
};

const TASKS: AiTask[] = ["chat_reply", "cheap_tasks", "vision", "voice"];
const input = "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[var(--accent-600)] focus:outline-none";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json as T;
}

export default function AiProvidersClient({ initial }: { initial: Provider[] }) {
  const [providers, setProviders] = useState<Provider[]>(initial);
  const [models, setModels] = useState<Record<string, string[]>>({});
  const [adding, setAdding] = useState("");

  const replace = (p: Provider) => setProviders((list) => list.map((x) => (x.id === p.id ? p : x)).sort((a, b) => a.priority - b.priority));

  async function add() {
    const preset = PROVIDER_PRESETS.find((p) => p.id === adding);
    if (!preset) return;
    try {
      const { provider } = await api<{ provider: Provider }>("/api/admin/ai-providers", {
        method: "POST",
        body: JSON.stringify({ kind: preset.kind, label: preset.label, baseUrl: preset.baseUrl || null }),
      });
      setProviders((l) => [...l, provider]);
      setAdding("");
      toast.success(preset.label + " added. Paste its API key next.");
    } catch (e) {
      // Custom endpoints need a base URL first; create them with a placeholder-free form below.
      toast.error(e instanceof Error ? e.message : "Could not add");
    }
  }

  const loadModels = useCallback(async (id: string) => {
    try {
      const r = await api<{ models: string[] }>(`/api/admin/ai-providers/${id}/models`);
      setModels((m) => ({ ...m, [id]: r.models }));
      toast.success(r.models.length + " models loaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load models");
    }
  }, []);

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="min-w-64 flex-1">
          <span className="text-xs font-semibold text-slate-500">Add a provider</span>
          <select value={adding} onChange={(e) => setAdding(e.target.value)} className={input + " mt-1"}>
            <option value="">Choose…</option>
            {PROVIDER_PRESETS.filter((p) => p.id !== "custom").map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!adding} onClick={() => void add()} className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-600)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          <Plus size={16} /> Add
        </button>
        <CustomProviderForm onCreated={(p) => setProviders((l) => [...l, p])} />
      </section>

      {!providers.length && <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">No providers yet. Add one above, paste its key, load its models and test it.</p>}

      <div className="grid gap-4 xl:grid-cols-2">
        {providers.map((p) => (
          <ProviderCard key={p.id} provider={p} models={models[p.id]} onLoadModels={() => void loadModels(p.id)} onChange={replace} onDeleted={() => setProviders((l) => l.filter((x) => x.id !== p.id))} />
        ))}
      </div>

      <RoutingCard providers={providers} models={models} />
    </div>
  );
}

function CustomProviderForm({ onCreated }: { onCreated: (p: Provider) => void }) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
        + Custom OpenAI-compatible
      </button>
    );
  }
  return (
    <div className="flex w-full flex-wrap items-end gap-2">
      <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name, e.g. My gateway" className={input + " max-w-56"} />
      <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://example.com/v1" className={input + " max-w-80"} />
      <button
        type="button"
        onClick={async () => {
          try {
            const { provider } = await api<{ provider: Provider }>("/api/admin/ai-providers", { method: "POST", body: JSON.stringify({ kind: "openai_compatible", label, baseUrl }) });
            onCreated(provider);
            setOpen(false);
            setLabel("");
            setBaseUrl("");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not add");
          }
        }}
        className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
      >
        Create
      </button>
    </div>
  );
}

function ProviderCard({ provider: p, models, onLoadModels, onChange, onDeleted }: { provider: Provider; models?: string[]; onLoadModels: () => void; onChange: (p: Provider) => void; onDeleted: () => void }) {
  const [form, setForm] = useState({
    label: p.label,
    baseUrl: p.baseUrl ?? "",
    apiKey: "",
    defaultModel: p.defaultModel ?? "",
    inputPricePer1M: p.inputPricePer1M?.toString() ?? "",
    outputPricePer1M: p.outputPricePer1M?.toString() ?? "",
    priority: String(p.priority),
  });
  const [busy, setBusy] = useState<"" | "save" | "test">("");
  const preset = PROVIDER_PRESETS.find((x) => x.label === p.label) ?? PROVIDER_PRESETS.find((x) => x.kind === p.kind);

  async function save(extra: Record<string, unknown> = {}) {
    setBusy("save");
    try {
      const body: Record<string, unknown> = {
        label: form.label,
        defaultModel: form.defaultModel,
        inputPricePer1M: form.inputPricePer1M,
        outputPricePer1M: form.outputPricePer1M,
        priority: Number(form.priority),
        ...extra,
      };
      if (p.kind === "openai_compatible" || form.baseUrl) body.baseUrl = form.baseUrl;
      if (form.apiKey.trim()) body.apiKey = form.apiKey;
      const { provider } = await api<{ provider: Provider }>(`/api/admin/ai-providers/${p.id}`, { method: "PATCH", body: JSON.stringify(body) });
      onChange(provider);
      setForm((f) => ({ ...f, apiKey: "" }));
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy("");
    }
  }

  async function toggle() {
    try {
      const { provider } = await api<{ provider: Provider }>(`/api/admin/ai-providers/${p.id}`, { method: "PATCH", body: JSON.stringify({ enabled: !p.enabled }) });
      onChange(provider);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change");
    }
  }

  async function test() {
    setBusy("test");
    try {
      const r = await api<{ ok: boolean; latencyMs: number; error: string | null; provider: Provider }>(`/api/admin/ai-providers/${p.id}/test`, { method: "POST", body: JSON.stringify({ model: form.defaultModel }) });
      onChange(r.provider);
      if (r.ok) toast.success(`Connected in ${r.latencyMs} ms`);
      else toast.error(r.error || "Test failed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Test failed");
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!window.confirm(`Delete ${p.label}? Its key and routing are removed.`)) return;
    try {
      await api(`/api/admin/ai-providers/${p.id}`, { method: "DELETE" });
      onDeleted();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete");
    }
  }

  const listId = `models-${p.id}`;
  return (
    <section className={`space-y-3 rounded-2xl border bg-white p-5 shadow-sm ${p.enabled ? "border-[var(--accent-600)]/40" : "border-slate-200"}`}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold">{p.label}</h3>
          <p className="text-xs text-slate-500">{KIND_LABELS[p.kind as keyof typeof KIND_LABELS] ?? p.kind} · priority {p.priority}</p>
        </div>
        <button type="button" role="switch" aria-checked={p.enabled} onClick={() => void toggle()} className={`relative h-6 w-11 rounded-full transition ${p.enabled ? "bg-[var(--accent-600)]" : "bg-slate-300"}`} title={p.enabled ? "Enabled" : "Disabled"}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${p.enabled ? "left-5" : "left-0.5"}`} />
        </button>
      </header>

      <div className="flex items-center gap-2 text-xs">
        {p.lastTestAt ? (
          p.lastTestOk ? (
            <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 size={14} /> Working · {p.lastTestLatencyMs} ms · {new Date(p.lastTestAt).toLocaleString()}</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-red-600" title={p.lastTestError ?? ""}><XCircle size={14} /> Failed · {(p.lastTestError ?? "").slice(0, 90)}</span>
          )
        ) : (
          <span className="text-slate-400">Not tested yet</span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="text-xs font-semibold text-slate-500">API key</span>
          <div className="relative mt-1">
            <KeyRound size={14} className="absolute left-3 top-3 text-slate-400" />
            <input type="password" autoComplete="new-password" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} placeholder={p.keyMask ? `${p.keyMask} (leave empty to keep)` : preset?.keyHint ?? "API key"} className={input + " pl-8"} />
          </div>
          {preset?.docs && <a href={preset.docs} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-[var(--accent-700)] underline">Where do I get a key?</a>}
        </label>
        <label>
          <span className="text-xs font-semibold text-slate-500">Name</span>
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} className={input + " mt-1"} />
        </label>
        <label>
          <span className="text-xs font-semibold text-slate-500">Priority (lower answers first)</span>
          <input type="number" min={0} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={input + " mt-1"} />
        </label>
        <label className="sm:col-span-2">
          <span className="text-xs font-semibold text-slate-500">Base URL {p.kind !== "openai_compatible" && "(optional)"}</span>
          <input value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder={p.kind === "openai_compatible" ? "https://…/v1" : "Default"} className={input + " mt-1"} />
        </label>
        <label className="sm:col-span-2">
          <span className="text-xs font-semibold text-slate-500">Default model</span>
          <div className="mt-1 flex gap-2">
            <input list={listId} value={form.defaultModel} onChange={(e) => setForm({ ...form, defaultModel: e.target.value })} placeholder="Type or load from the provider" className={input} />
            <button type="button" onClick={onLoadModels} disabled={!p.hasKey} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm disabled:opacity-40" title={p.hasKey ? "Load models" : "Save a key first"}>
              <RefreshCw size={14} /> Load models
            </button>
          </div>
          <datalist id={listId}>{(models ?? []).map((m) => <option key={m} value={m} />)}</datalist>
        </label>
        <label>
          <span className="text-xs font-semibold text-slate-500">Input price / 1M tokens (USD)</span>
          <input inputMode="decimal" value={form.inputPricePer1M} onChange={(e) => setForm({ ...form, inputPricePer1M: e.target.value })} className={input + " mt-1"} />
        </label>
        <label>
          <span className="text-xs font-semibold text-slate-500">Output price / 1M tokens (USD)</span>
          <input inputMode="decimal" value={form.outputPricePer1M} onChange={(e) => setForm({ ...form, outputPricePer1M: e.target.value })} className={input + " mt-1"} />
        </label>
      </div>

      <footer className="flex flex-wrap items-center gap-2 pt-1">
        <button type="button" disabled={busy !== ""} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {busy === "save" ? "Saving…" : "Save"}
        </button>
        <button type="button" disabled={busy !== "" || !p.hasKey} onClick={() => void test()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40" title={p.hasKey ? "Make a tiny real call" : "Save a key first"}>
          {busy === "test" ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />} Test connection
        </button>
        {p.hasKey && (
          <button type="button" onClick={() => void save({ clearKey: true })} className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:text-red-600">
            Remove key
          </button>
        )}
        <button type="button" onClick={() => void remove()} className="ml-auto rounded-lg p-2 text-slate-400 hover:text-red-600" title="Delete provider">
          <Trash2 size={16} />
        </button>
      </footer>
    </section>
  );
}

type Route = { task: string; providerId: string; model: string };
type Account = { id: string; name: string; platform: string };

function RoutingCard({ providers, models }: { providers: Provider[]; models: Record<string, string[]> }) {
  const [scope, setScope] = useState("global");
  const [rows, setRows] = useState<Record<string, { providerId: string; model: string }>>({});
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<{ routes: Route[]; accounts: Account[] }>(`/api/admin/ai-routes?scope=${encodeURIComponent(scope)}`)
      .then((r) => {
        if (cancelled) return;
        setAccounts(r.accounts);
        setRows(Object.fromEntries(r.routes.map((x) => [x.task, { providerId: x.providerId, model: x.model }])));
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not load routing"));
    return () => {
      cancelled = true;
    };
  }, [scope]);

  async function save() {
    setBusy(true);
    try {
      await api("/api/admin/ai-routes", { method: "PUT", body: JSON.stringify({ scope, routes: TASKS.map((task) => ({ task, providerId: rows[task]?.providerId || null, model: rows[task]?.model || "" })) }) });
      toast.success("Routing saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-bold">Model routing</h3>
          <p className="text-xs text-slate-500">Which provider and model each task uses. Empty = use the first enabled provider. A page/number override beats the organization, which beats global.</p>
        </div>
        <select value={scope} onChange={(e) => setScope(e.target.value)} className={input + " max-w-xs"}>
          <option value="global">Global default</option>
          <option value="org">This organization</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.platform === "WHATSAPP" ? "WhatsApp" : "Page"}: {a.name}</option>
          ))}
        </select>
      </header>
      <div className="divide-y divide-slate-100">
        {TASKS.map((task) => {
          const row = rows[task] ?? { providerId: "", model: "" };
          const listId = `route-${task}`;
          return (
            <div key={task} className="grid gap-2 py-3 md:grid-cols-[220px_1fr_1fr] md:items-center">
              <div>
                <p className="text-sm font-semibold">{TASK_LABELS[task].label}</p>
                <p className="text-xs text-slate-500">{TASK_LABELS[task].hint}</p>
              </div>
              <select value={row.providerId} onChange={(e) => setRows({ ...rows, [task]: { providerId: e.target.value, model: providers.find((p) => p.id === e.target.value)?.defaultModel ?? "" } })} className={input}>
                <option value="">{scope === "global" ? "First enabled provider" : "Inherit"}</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}{p.enabled ? "" : " (disabled)"}</option>
                ))}
              </select>
              <input list={listId} disabled={!row.providerId} value={row.model} onChange={(e) => setRows({ ...rows, [task]: { ...row, model: e.target.value } })} placeholder="Model" className={input + " disabled:bg-slate-50"} />
              <datalist id={listId}>{(models[row.providerId] ?? []).map((m) => <option key={m} value={m} />)}</datalist>
            </div>
          );
        })}
      </div>
      <button type="button" disabled={busy} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? "Saving…" : "Save routing"}
      </button>
    </section>
  );
}
