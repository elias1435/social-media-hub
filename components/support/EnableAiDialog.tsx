"use client";
import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bot } from "lucide-react";
import { AI_TEXT as T } from "@/lib/support/ai-strings";

/**
 * Confirmation before AI replies go live (brief §4.3). When the catalog is empty it shows a "now vs after adding
 * products" example. `confirm(scope)` resolves true when the user turns the AI on.
 */
export function useEnableAiConfirm() {
  const [state, setState] = useState<{ emptyCatalog: boolean } | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback(async (scope: string) => {
    const account = scope && scope !== "org" ? scope : "all";
    const res = await fetch("/api/support/catalog?account=" + encodeURIComponent(account), { cache: "no-store" }).catch(() => null);
    const json = res?.ok ? await res.json().catch(() => null) : null;
    const active = Array.isArray(json?.items) ? json.items.filter((i: { active?: boolean }) => i.active !== false).length : 1;
    setState({ emptyCatalog: active === 0 });
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setState(null);
  };

  const dialog = state ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="enable-ai-title">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${state.emptyCatalog ? "bg-amber-50 text-amber-600" : "bg-[var(--accent-50)] text-[var(--accent-600)]"}`}>
            {state.emptyCatalog ? <AlertTriangle size={20} /> : <Bot size={20} />}
          </span>
          <div className="min-w-0">
            <h2 id="enable-ai-title" className="font-bold text-slate-900">{state.emptyCatalog ? T.emptyCatalogTitle : T.enableTitle}</h2>
            <p className="mt-1 text-sm text-slate-600">{state.emptyCatalog ? T.emptyCatalogBody : T.enableBody}</p>
          </div>
        </div>
        {state.emptyCatalog && (
          <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
            <p className="font-medium text-slate-700">{T.exampleQuestion}</p>
            <p className="rounded-lg bg-white px-3 py-2 text-slate-500 line-through decoration-slate-300">{T.exampleNow}</p>
            <p className="rounded-lg bg-green-50 px-3 py-2 text-green-800">{T.exampleAfter}</p>
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2 text-sm font-semibold">
          <button type="button" onClick={() => close(false)} className="rounded-lg px-3 py-2 text-slate-600">
            {T.cancel}
          </button>
          {state.emptyCatalog && (
            <Link href="/support/catalog" onClick={() => close(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-slate-800">
              {T.addProducts}
            </Link>
          )}
          <button type="button" onClick={() => close(true)} className={`rounded-lg px-3 py-2 text-white ${state.emptyCatalog ? "bg-amber-600" : "bg-[var(--accent-600)]"}`}>
            {state.emptyCatalog ? T.turnOnAnyway : T.turnOn}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return { confirm, dialog };
}
