"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Runs `fn` now and every `intervalMs`, pausing while the tab is hidden.
 * One place to swap polling for SSE later (spec §5.5). Returns whether the last run succeeded.
 */
export function usePolling(fn: () => Promise<boolean | void>, intervalMs: number, enabled = true) {
  const saved = useRef(fn);
  const [ok, setOk] = useState(true);
  useEffect(() => {
    saved.current = fn;
  }, [fn]);
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        try {
          const r = await saved.current();
          if (!stopped) setOk(r !== false);
        } catch {
          if (!stopped) setOk(false);
        }
      }
      if (!stopped) timer = setTimeout(tick, intervalMs);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        if (timer) clearTimeout(timer);
        void tick();
      }
    };
    void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs, enabled]);
  return ok;
}
