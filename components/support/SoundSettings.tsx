"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff, Volume2 } from "lucide-react";
import type { StringKey } from "@/lib/support/strings";
import { playChime, setSoundEnabled, soundEnabled, SOUND_EVENT } from "@/lib/support/sound";

function useSoundState() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    queueMicrotask(() => setOn(soundEnabled()));
    const sync = (e: Event) => setOn(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener(SOUND_EVENT, sync);
    return () => window.removeEventListener(SOUND_EVENT, sync);
  }, []);
  return on;
}

/** Compact bell button for the inbox header. */
export function SoundToggleButton({ t }: { t: (k: StringKey) => string }) {
  const on = useSoundState();
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        setSoundEnabled(!on);
        if (!on) playChime(true);
      }}
      title={on ? t("soundOn") : t("soundOff")}
      aria-label={on ? t("soundOn") : t("soundOff")}
      className={`flex h-8 w-8 items-center justify-center rounded-lg border ${on ? "border-slate-200 bg-white text-slate-700" : "border-slate-200 bg-slate-100 text-slate-400"}`}
    >
      {on ? <Bell size={16} /> : <BellOff size={16} />}
    </button>
  );
}

type Permission = "default" | "granted" | "denied" | "unsupported";

/** Full settings card: sound on/off, test sound, desktop notification permission. */
export default function SoundSettings({ t }: { t: (k: StringKey) => string }) {
  const on = useSoundState();
  const [permission, setPermission] = useState<Permission>("default");
  useEffect(() => {
    queueMicrotask(() => setPermission("Notification" in window ? (Notification.permission as Permission) : "unsupported"));
  }, []);

  async function askPermission() {
    if (!("Notification" in window)) return;
    setPermission((await Notification.requestPermission()) as Permission);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-4">
        <Volume2 size={20} className="text-[var(--accent-600)]" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t("soundTitle")}</p>
          <p className="text-xs text-slate-500">{t("soundHint")}</p>
        </div>
        <button type="button" onClick={() => playChime(true)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">
          {t("testSound")}
        </button>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
          <span className="relative inline-flex">
            <input type="checkbox" className="peer sr-only" checked={on} onChange={(e) => setSoundEnabled(e.target.checked)} />
            <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-[var(--accent-600)]" />
            <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
          </span>
          {on ? t("soundOn") : t("soundOff")}
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-4">
        <Bell size={20} className="text-[var(--accent-600)]" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t("desktopTitle")}</p>
          <p className="text-xs text-slate-500">{t("desktopHint")}</p>
        </div>
        {permission === "default" ? (
          <button type="button" onClick={() => void askPermission()} className="rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-xs font-semibold text-white">
            {t("desktopEnable")}
          </button>
        ) : (
          <span className={`text-xs font-semibold ${permission === "granted" ? "text-green-700" : "text-amber-700"}`}>
            {permission === "granted" ? t("desktopOn") : permission === "denied" ? t("desktopBlocked") : t("desktopUnsupported")}
          </span>
        )}
      </div>
    </div>
  );
}
