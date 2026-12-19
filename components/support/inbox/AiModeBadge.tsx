"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bot } from "lucide-react";
import type { StringKey } from "@/lib/support/strings";

type Summary = { org: { mode: string; activeNow: boolean }; accounts: { id: string; mode: string; activeNow: boolean }[] };

/** Inbox header indicator of the global AI switch (brief §4.2). Refreshes every minute. */
export default function AiModeBadge({ accountId, t }: { accountId: string | null; t: (k: StringKey) => string }) {
  const [data, setData] = useState<Summary | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/support/ai-settings?summary=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!cancelled && j) setData(j);
        })
        .catch(() => null);
    void load();
    const timer = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);
  if (!data) return null;
  const rows = accountId ? data.accounts.filter((a) => a.id === accountId) : [data.org, ...data.accounts];
  const anyActive = rows.some((r) => r.mode !== "OFF" && r.activeNow);
  const anySchedule = rows.some((r) => r.mode === "SCHEDULE");
  const label = anyActive ? (rows.every((r) => r.mode === "ON") || !anySchedule ? t("autoOn") : t("autoScheduleActive")) : anySchedule ? t("autoScheduleWaiting") : t("autoOff");
  return (
    <Link href="/support" className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${anyActive ? "bg-green-50 text-green-700 ring-1 ring-green-200" : "bg-slate-100 text-slate-600"}`} title={t("autoReply")}>
      <Bot size={14} /> {t("autoReply")}: {label}
    </Link>
  );
}
