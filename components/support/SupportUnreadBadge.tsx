"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { usePolling } from "./usePolling";
import { playChime, SUPPORT_BADGE_FLAG } from "@/lib/support/sound";
import { channelLabel } from "./inbox/ChannelIcon";
import type { Channel } from "./inbox/types";

type Latest = { id: string; key: string; contactName: string | null; channel: Channel; preview: string | null };

function showDesktopNotification(latest: Latest, open: (href: string) => void) {
  if (!("Notification" in window) || Notification.permission !== "granted" || document.visibilityState === "visible") return;
  const n = new Notification((channelLabel[latest.channel] ?? "Message") + ": " + (latest.contactName || "New message"), { body: latest.preview ?? "", tag: "support-" + latest.id });
  n.onclick = () => {
    window.focus();
    open("/support/inbox?c=" + encodeURIComponent(latest.id));
  };
}

// Sidebar badge for the Support inbox: unread conversations this user can see.
export default function SupportUnreadBadge() {
  const [total, setTotal] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const lastKey = useRef<string | null | undefined>(undefined);
  const router = useRouter();
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w[SUPPORT_BADGE_FLAG] = true;
    const askPermission = () => {
      if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
    };
    window.addEventListener("click", askPermission, { once: true });
    return () => {
      w[SUPPORT_BADGE_FLAG] = false;
      window.removeEventListener("click", askPermission);
    };
  }, []);
  const poll = useCallback(async () => {
    const res = await fetch("/api/support/unread", { cache: "no-store" });
    if (res.status === 401 || res.status === 403) {
      setEnabled(false);
      return true;
    }
    if (!res.ok) return false;
    const json = (await res.json()) as { total?: number; latest?: Latest | null };
    const count = Number(json.total ?? 0);
    setTotal(count);
    const base = document.title.replace(/^\(\d+\+?\)\s*/, "");
    document.title = count > 0 ? "(" + (count > 99 ? "99+" : count) + ") " + base : base;
    const key = json.latest?.key ?? null;
    if (lastKey.current !== undefined && json.latest && key && key !== lastKey.current) {
      playChime();
      showDesktopNotification(json.latest, (href) => router.push(href));
      window.dispatchEvent(new Event("support:new-message"));
    }
    lastKey.current = key;
    return true;
  }, [router]);
  usePolling(poll, 10000, enabled);
  if (total <= 0) return null;
  return <span className="min-w-[20px] rounded-full bg-[var(--accent-600)] px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white ring-1 ring-white/40">{total > 99 ? "99+" : total}</span>;
}
