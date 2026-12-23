"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Bot, GraduationCap } from "lucide-react";
import SandboxChat, { type ArenaAccount } from "./SandboxChat";
import TrainerPanel from "./TrainerPanel";
import LearnPanel from "./LearnPanel";
import Tour from "@/components/support/Tour";
import { useEnableAiConfirm } from "@/components/support/EnableAiDialog";
import { AI_TEXT, SETUP_TEXT as T } from "@/lib/support/ai-strings";

type Summary = { org: { mode: string }; accounts: { id: string; mode: string; own: boolean }[] };

/** Real-customer AI switch for the selected page/number, with the go-live confirmation. */
function RealAiSwitch({ accountId }: { accountId: string }) {
  const [mode, setMode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useEnableAiConfirm();
  const load = useCallback(async () => {
    const res = await fetch("/api/support/ai-settings?summary=1", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as Summary;
    setMode(json.accounts.find((a) => a.id === accountId)?.mode ?? json.org.mode);
  }, [accountId]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function toggle() {
    if (mode == null || busy) return;
    const next = mode === "OFF" ? "ON" : "OFF";
    if (next === "ON" && !(await confirm(accountId))) return;
    setBusy(true);
    const res = await fetch("/api/support/ai-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope: accountId, mode: next }) });
    setBusy(false);
    if (!res.ok) return toast.error((await res.json().catch(() => ({}))).error || "Could not change");
    toast.success(next === "ON" ? "AI auto-replies are on" : "AI auto-replies are off");
    void load();
  }

  const on = mode != null && mode !== "OFF";
  return (
    <div className="flex items-center gap-2 text-xs font-semibold" data-tour="real-switch">
      {dialog}
      <span className="text-slate-600">{T.aiRealSwitch}</span>
      <button type="button" role="switch" aria-checked={on} disabled={mode == null || busy} onClick={() => void toggle()} className={`relative h-6 w-11 rounded-full transition disabled:opacity-50 ${on ? "bg-green-600" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
      <span className={on ? "text-green-700" : "text-slate-500"}>{mode ? AI_TEXT.modes[mode] ?? mode : "…"}</span>
    </div>
  );
}

export default function AiSetupClient({ accounts, initialAccountId, isAdmin }: { accounts: ArenaAccount[]; initialAccountId: string; isAdmin: boolean }) {
  const [accountId, setAccountId] = useState(initialAccountId);
  const [teachScope, setTeachScope] = useState("org");
  const [tab, setTab] = useState<"trainer" | "learn">("trainer");
  const [trainerKey, setTrainerKey] = useState(0);
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];

  return (
    <div className="grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
      <Tour
        tourKey="ai-setup"
        steps={[
          { selector: "[data-tour='phone']", title: "Test like a customer", body: "Chat here as if you were a customer. The AI answers exactly as it would on Messenger or WhatsApp, but nothing is sent." },
          { selector: "[data-tour='trainer']", title: "Teach the AI", body: "Tell the AI Assistant about prices, delivery and payment in your own words, or attach a price list." },
          { selector: "[data-tour='learn']", title: "Learn from your team", body: "Let the AI read your team's past replies, then approve the facts and the reply style it should copy." },
          { selector: "[data-tour='real-switch']", title: "Go live", body: "When the answers look right, turn on AI replies for this page or number." },
        ]}
      />
      <section className="flex flex-col items-center gap-3">
        <div className="flex w-full max-w-[360px] flex-wrap items-center justify-between gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-semibold text-slate-600">
            {T.page}
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white p-1.5 text-sm font-normal">
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.channel === "WHATSAPP" ? "WhatsApp" : "Facebook"}: {a.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div data-tour="phone" className="relative h-[640px] w-full max-w-[340px] rounded-[2.75rem] border-[10px] border-slate-900 bg-slate-900 shadow-xl">
          <div className="absolute left-1/2 top-1.5 z-10 h-5 w-24 -translate-x-1/2 rounded-full bg-slate-900" aria-hidden />
          <div className="h-full overflow-hidden rounded-[2.1rem] bg-white pt-6">
            <SandboxChat key={account.id} account={account} isAdmin={isAdmin} />
          </div>
        </div>
        <RealAiSwitch key={"sw-" + account.id} accountId={account.id} />
      </section>
      <section className="flex min-h-[640px] flex-col rounded-2xl lg:h-[720px] lg:min-h-0 border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 pb-3">
          <div role="tablist" className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
            <button type="button" role="tab" aria-selected={tab === "trainer"} data-tour="trainer" onClick={() => setTab("trainer")} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === "trainer" ? "bg-white shadow-sm" : "text-slate-500"}`}>
              <Bot size={15} /> {T.trainerTab}
            </button>
            <button type="button" role="tab" aria-selected={tab === "learn"} data-tour="learn" onClick={() => setTab("learn")} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === "learn" ? "bg-white shadow-sm" : "text-slate-500"}`}>
              <GraduationCap size={15} /> {T.learnTab}
            </button>
          </div>
          <label className="ml-auto flex items-center gap-2 text-xs font-semibold text-slate-600">
            {T.applyTo}
            <select value={teachScope} onChange={(e) => setTeachScope(e.target.value)} className="rounded-lg border border-slate-200 p-1.5 text-xs font-normal">
              <option value="org">{AI_TEXT.scopeOrg}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} only
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="min-h-0 flex-1 pt-3">
          {tab === "trainer" ? <TrainerPanel key={teachScope + trainerKey} scope={teachScope} /> : <LearnPanel key={teachScope} scope={teachScope} onChanged={() => setTrainerKey((k) => k + 1)} />}
        </div>
      </section>
    </div>
  );
}
