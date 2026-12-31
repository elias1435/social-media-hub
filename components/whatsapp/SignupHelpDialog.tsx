"use client";

import { useEffect } from "react";
import { ExternalLink, X } from "lucide-react";
import { SIGNUP_TEXT as T, signupHelp } from "./signup-help";

export type SignupFailure = { message?: string; code?: string; step?: string };

export default function SignupHelpDialog({ failure, onClose, onRetry }: { failure: SignupFailure; onClose: () => void; onRetry: () => void }) {
  const help = signupHelp(failure.code);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 text-left sm:items-center" role="dialog" aria-modal="true" aria-labelledby="signup-help-title">
      <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
        <header className="flex items-start justify-between gap-3">
          <h2 id="signup-help-title" className="text-lg font-bold text-slate-900">{help.title}</h2>
          <button type="button" onClick={onClose} aria-label={T.close} autoFocus className="rounded p-1 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </header>
        {(failure.message || failure.step) && (
          <div role="alert" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {failure.message && (
              <p>
                {failure.code ? `${T.metaSaid}: ` : ""}
                {failure.message}
                {failure.code ? ` (${T.code} ${failure.code})` : ""}
              </p>
            )}
            {failure.step && <p className="mt-1 text-xs">{T.stoppedAt}: {failure.step}</p>}
          </div>
        )}
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-slate-700">
          {help.steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <a href="https://business.facebook.com/settings" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600">
            {T.settings} <ExternalLink size={14} aria-hidden="true" />
          </a>
          <button type="button" onClick={onRetry} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">{T.retry}</button>
        </div>
      </div>
    </div>
  );
}
