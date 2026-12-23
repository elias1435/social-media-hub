"use client";

import { useEffect, useRef, useState } from "react";
import { soundEnabled, SUPPORT_BADGE_FLAG } from "@/lib/support/sound";

type Latest = { id: string; contactName: string | null; contactWaId: string; body: string; accountId: string };

const POLL_MS = 4000;

// Short two-tone chime generated with Web Audio (no sound file needed).
function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [880, 1175].forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const start = ctx.currentTime + i * 0.16;
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + 0.32);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    // audio blocked until the user interacts with the page
  }
}

// Sidebar badge: polls unread WhatsApp messages, beeps on new ones, updates the tab title
// and shows a desktop notification when the tab is in the background.
export default function WhatsAppUnreadBadge() {
  const [total, setTotal] = useState(0);
  const lastId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const askPermission = () => {
      if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
    };
    window.addEventListener("click", askPermission, { once: true });

    let stopped = false;
    const poll = async () => {
      if (stopped) return;
      try {
        const res = await fetch("/api/whatsapp/unread", { cache: "no-store" });
        if (res.status === 401 || res.status === 403) {
          stopped = true;
          return;
        }
        if (!res.ok) return;
        const json = (await res.json()) as { total?: number; latest?: Latest | null };
        const count = Number(json.total ?? 0);
        setTotal(count);

        // The Support inbox badge owns the tab title and the chime when it is on the page.
        const supportBadge = Boolean((window as unknown as Record<string, unknown>)[SUPPORT_BADGE_FLAG]);
        if (!supportBadge) {
          const base = document.title.replace(/^\(\d+\+?\)\s*/, "");
          document.title = count > 0 ? "(" + (count > 99 ? "99+" : count) + ") " + base : base;
        }

        const latest = json.latest ?? null;
        const id = latest?.id ?? null;
        if (lastId.current !== undefined && latest && id !== lastId.current && !supportBadge) {
          if (soundEnabled()) beep();
          window.dispatchEvent(new CustomEvent("whatsapp:new-message", { detail: latest }));
          if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
            const n = new Notification("WhatsApp: " + (latest.contactName ?? "+" + latest.contactWaId), {
              body: latest.body,
              tag: "whatsapp-" + latest.contactWaId,
            });
            n.onclick = () => {
              window.focus();
              window.location.href = "/support/inbox?account=" + latest.accountId;
            };
          }
        }
        lastId.current = id;
      } catch {
        // network hiccup; try again next tick
      }
    };

    const onRead = () => void poll();
    window.addEventListener("whatsapp:read", onRead);
    void poll();
    const t = setInterval(() => void poll(), POLL_MS);
    return () => {
      stopped = true;
      clearInterval(t);
      window.removeEventListener("click", askPermission);
      window.removeEventListener("whatsapp:read", onRead);
    };
  }, []);

  if (total <= 0) return null;
  return (
    <span className="min-w-[20px] rounded-full bg-green-500 px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white">
      {total > 99 ? "99+" : total}
    </span>
  );
}
