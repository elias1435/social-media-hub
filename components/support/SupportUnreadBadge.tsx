"use client";
import { useCallback, useRef, useState } from "react";
import { usePolling } from "./usePolling";

// Sidebar badge for the Support inbox: unread conversations this user can see.
export default function SupportUnreadBadge() {
  const [total, setTotal] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const lastKey = useRef<string | null | undefined>(undefined);
  const poll = useCallback(async () => {
    const res = await fetch("/api/support/unread", { cache: "no-store" });
    if (res.status === 401 || res.status === 403) {
      setEnabled(false);
      return true;
    }
    if (!res.ok) return false;
    const json = (await res.json()) as { total?: number; latest?: { key: string } | null };
    setTotal(Number(json.total ?? 0));
    const key = json.latest?.key ?? null;
    if (lastKey.current !== undefined && key && key !== lastKey.current) window.dispatchEvent(new Event("support:new-message"));
    lastKey.current = key;
    return true;
  }, []);
  usePolling(poll, 15000, enabled);
  if (total <= 0) return null;
  return <span className="min-w-[20px] rounded-full bg-[var(--accent-600)] px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white ring-1 ring-white/40">{total > 99 ? "99+" : total}</span>;
}
