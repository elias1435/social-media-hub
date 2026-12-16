"use client";

import { useState } from "react";

// Admin-only form to register a number with its Phone Number ID, WABA ID and an access token.
// Intended for Meta's test number (Connect on WhatsApp > Step 1. Try it out) or a system user token.
export default function ManualNumberForm() {
  const [open, setOpen] = useState(false);
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setStatus("");
    const res = await fetch("/api/whatsapp/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phoneNumberId, wabaId, accessToken }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    setAccessToken("");
    if (!res.ok) {
      setError(json.error ?? "Could not add this number.");
      return;
    }
    setStatus("Added " + (json.name ?? "number") + (json.phone ? " (" + json.phone + ")" : "") + ".");
    window.location.reload();
  };

  return (
    <section className="mt-5 rounded-xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold text-slate-700"
      >
        <span>Add number manually (test number / system user)</span>
        <span className="text-xs text-slate-400">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <form onSubmit={submit} className="space-y-3 border-t border-slate-200 p-5">
          <p className="text-xs text-slate-500">
            Copy the IDs from Meta app &gt; Connect on WhatsApp &gt; Step 1. Try it out. The token is checked with Meta and stored encrypted;
            it is never shown again. Meta&apos;s temporary token expires after about 24 hours, so use a system user token for longer use.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-slate-500">Phone Number ID</span>
              <input required inputMode="numeric" value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-slate-500">WhatsApp Business Account ID</span>
              <input required inputMode="numeric" value={wabaId} onChange={(e) => setWabaId(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2" />
            </label>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-slate-500">Access token</span>
            <input required type="password" autoComplete="off" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2" />
          </label>
          {error && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
          {status && <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{status}</p>}
          <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {busy ? "Checking with Meta..." : "Add number"}
          </button>
        </form>
      )}
    </section>
  );
}
