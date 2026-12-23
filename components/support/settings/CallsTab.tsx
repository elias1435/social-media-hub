"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PhoneCall, PlugZap } from "lucide-react";
import { CALL_TEXT as T } from "@/lib/support/call-strings";

type Settings = {
  enabled: boolean;
  providerName: string;
  sipWssUrl: string;
  sipDomain: string;
  username: string;
  passwordSaved: boolean;
  callerNumber: string;
  recordCalls: boolean;
  lastTestOk: boolean | null;
  lastTestAt: string | null;
  lastTestError: string | null;
};

export default function CallsTab() {
  const [s, setS] = useState<Settings | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "test">("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/support/call-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j) return;
        setS(j.settings);
        setMissing(j.missing);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    if (!s) return;
    setBusy("save");
    const res = await fetch("/api/support/call-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...s, password, clearPassword }) });
    const j = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) return toast.error(j.error || "Could not save");
    setS(j.settings);
    setMissing(j.missing);
    setPassword("");
    setClearPassword(false);
    toast.success(T.saved);
  }

  async function test() {
    setBusy("test");
    const res = await fetch("/api/support/call-settings/test", { method: "POST" });
    const j = await res.json().catch(() => ({}));
    setBusy("");
    if (j.settings) setS(j.settings);
    if (!res.ok) return toast.error(j.error || "Test failed");
    if (j.ok) toast.success(T.testOk);
    else toast.error(j.error || "Test failed");
  }

  if (!s) return <p className="text-slate-500">Loading…</p>;
  const configured = missing.length === 0;
  const status = !configured ? T.statusNotSetUp : s.enabled ? T.statusOn : T.statusOff;
  const tone = !configured ? "bg-slate-100 text-slate-700" : s.enabled ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800";
  const input = "mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm";
  const field = (key: "providerName" | "sipWssUrl" | "sipDomain" | "username" | "callerNumber", label: string, help?: string, placeholder?: string, inputMode?: "tel" | "url") => (
    <label className="block text-xs font-medium text-slate-600">
      {label}
      <input value={s[key]} placeholder={placeholder} inputMode={inputMode} autoComplete="off" spellCheck={false} onChange={(e) => setS({ ...s, [key]: e.target.value })} className={input} />
      {help && <span className="mt-1 block font-normal text-slate-500">{help}</span>}
    </label>
  );

  return (
    <div className="max-w-2xl space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <PhoneCall size={18} className="text-[var(--accent-600)]" aria-hidden="true" />
        <h3 className="font-semibold text-slate-900">{T.title}</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{status}</span>
      </div>
      <p className="text-slate-600">{T.help}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("providerName", T.providerName, undefined, T.providerPlaceholder)}
        {field("callerNumber", T.callerNumber, T.callerHelp, "09612345678", "tel")}
        <div className="sm:col-span-2">{field("sipWssUrl", T.sipWssUrl, T.sipWssHelp, "wss://sip.provider.com:7443", "url")}</div>
        {field("sipDomain", T.sipDomain, T.sipDomainHelp, "sip.provider.com")}
        {field("username", T.username)}
        <label className="block text-xs font-medium text-slate-600 sm:col-span-2">
          {T.password}
          <input type="password" value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} className={input} />
          <span className="mt-1 block font-normal text-slate-500">{s.passwordSaved ? T.passwordSaved : T.passwordNone} {T.privacy}</span>
          {s.passwordSaved && (
            <span className="mt-1 flex items-center gap-2 font-normal"><input type="checkbox" checked={clearPassword} onChange={(e) => setClearPassword(e.target.checked)} /> {T.clearPassword}</span>
          )}
        </label>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={s.recordCalls} onChange={(e) => setS({ ...s, recordCalls: e.target.checked })} /> {T.recordCalls}</label>
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> {T.enabled}
        <span className="font-normal text-slate-500">{T.enabledHelp}</span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy !== ""} onClick={() => void save()} className="rounded-lg bg-[var(--accent-600)] px-4 py-2 font-semibold text-white disabled:opacity-50">{T.save}</button>
        <button type="button" disabled={busy !== "" || !s.sipWssUrl} onClick={() => void test()} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 font-semibold disabled:opacity-50">
          <PlugZap size={14} /> {busy === "test" ? T.testing : T.test}
        </button>
        <span className="text-xs text-slate-500">{T.testHelp}</span>
      </div>
      {s.lastTestAt && (
        <p className={`text-xs ${s.lastTestOk ? "text-green-700" : "text-red-700"}`} role="status">
          {T.lastTest}: {new Date(s.lastTestAt).toLocaleString()} · {s.lastTestOk ? T.testOk : s.lastTestError}
        </p>
      )}
      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{T.dialerNote}</p>
    </div>
  );
}
