"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bot } from "lucide-react";
import ChannelIcon from "@/components/support/inbox/ChannelIcon";
import { AI_TEXT } from "@/lib/support/ai-strings";
import { useEnableAiConfirm } from "@/components/support/EnableAiDialog";

type Summary = {
  providerReady: boolean;
  org: { mode: string; activeNow: boolean };
  accounts: { id: string; name: string; platform: string; own: boolean; mode: string; activeNow: boolean }[];
};

function Badge({ mode, active }: { mode: string; active: boolean }) {
  const tone = mode === "OFF" ? "bg-slate-100 text-slate-600" : active ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{AI_TEXT.modes[mode] ?? mode}{mode === "SCHEDULE" ? (active ? " · active now" : " · waiting") : ""}</span>;
}

/** Global AI switch per page/number (brief §4.2), shown on the Support overview. */
export default function AiStatusCard({ canConfigure }: { canConfigure: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<Summary | null>(null);
  const [busy, setBusy] = useState("");
  const { confirm: confirmEnable, dialog } = useEnableAiConfirm();

  async function load() {
    const res = await fetch("/api/support/ai-settings?summary=1", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/support/ai-settings?summary=1", { cache: "no-store" }).then(async (r) => {
      if (r.ok && !cancelled) setData(await r.json());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function setMode(scope: string, mode: string, current: string) {
    if (mode === current) return;
    if (mode === "SCHEDULE") {
      router.push("/support/settings?tab=ai");
      return;
    }
    if (mode === "ON" && current === "OFF" && !(await confirmEnable(scope))) return;
    setBusy(scope);
    const res = await fetch("/api/support/ai-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, mode }) });
    setBusy("");
    if (!res.ok) return toast.error((await res.json().catch(() => ({}))).error || "Could not change");
    toast.success(mode === "ON" ? "AI auto-replies are on" : "AI auto-replies are off");
    void load();
  }

  if (!data) return <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-400 shadow-sm">Loading AI status…</div>;
  const rows = [{ id: "org", name: AI_TEXT.scopeOrg, platform: "", own: true, mode: data.org.mode, activeNow: data.org.activeNow }, ...data.accounts];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      {dialog}
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-bold"><Bot size={18} className="text-[var(--accent-600)]" /> AI auto-replies</h2>
        {canConfigure && <Link href="/support/settings?tab=ai" className="text-xs font-semibold text-[var(--accent-700)] hover:underline">AI behaviour</Link>}
      </div>
      {!data.providerReady && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{AI_TEXT.noProvider}</p>}
      <div className="mt-3 divide-y divide-slate-100 text-sm">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
            {r.platform ? <ChannelIcon channel={r.platform === "WHATSAPP" ? "WHATSAPP" : "FACEBOOK"} size={16} /> : <Bot size={16} className="text-slate-400" />}
            <span className="min-w-0 flex-1 truncate">
              {r.name}
              {r.id !== "org" && !r.own && <span className="ml-1 text-xs text-slate-400">(organization setting)</span>}
            </span>
            {canConfigure ? (
              <div className="flex overflow-hidden rounded-lg border border-slate-200 text-xs font-semibold" aria-busy={busy === r.id}>
                {(["OFF", "ON", "SCHEDULE"] as const).map((m) => (
                  <button key={m} type="button" disabled={busy !== ""} onClick={() => void setMode(r.id, m, r.mode)} className={`px-2.5 py-1 ${r.mode === m ? (m === "OFF" ? "bg-slate-800 text-white" : "bg-[var(--accent-600)] text-white") : "bg-white text-slate-600"}`}>
                    {AI_TEXT.modes[m]}
                  </button>
                ))}
              </div>
            ) : (
              <Badge mode={r.mode} active={r.activeNow} />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
