"use client";
import { useEffect, useLayoutEffect, useState } from "react";

export type TourStep = { selector: string; title: string; body: string };

const TEXT = { step: "Step", of: "of", next: "Next", done: "Got it", skip: "Skip this page", off: "Turn off all guides" };

/**
 * Tiny in-house first-visit tour (brief §4.7): one popover per step next to the element matching `selector`.
 * Finished/skipped tours and "turn off all guides" are stored per user via /api/support/tours.
 */
export default function Tour({ tourKey, steps }: { tourKey: string; steps: TourStep[] }) {
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/support/tours", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json && !json.dismissedAll && !json.done.includes(tourKey)) setActive(true);
      });
    return () => {
      cancelled = true;
    };
  }, [tourKey]);

  const step = steps[index];
  useLayoutEffect(() => {
    if (!active || !step) return;
    const measure = () => {
      const el = document.querySelector(step.selector);
      if (el && el.getClientRects().length) {
        el.scrollIntoView({ block: "nearest" });
        setBox(el.getBoundingClientRect());
      } else setBox(null);
    };
    const t = setTimeout(measure, 50);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [active, step]);

  function finish(action: "done" | "dismissAll") {
    setActive(false);
    void fetch("/api/support/tours", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tourKey, action }) });
  }

  if (!active || !step) return null;
  const width = 300;
  const vw = typeof window === "undefined" ? 1024 : window.innerWidth;
  const vh = typeof window === "undefined" ? 768 : window.innerHeight;
  const top = box ? (box.bottom + 190 < vh ? box.bottom + 10 : Math.max(10, box.top - 190)) : vh / 2 - 90;
  const left = box ? Math.min(Math.max(10, box.left), vw - width - 10) : vw / 2 - width / 2;
  const last = index === steps.length - 1;

  return (
    <>
      {box && <div aria-hidden className="pointer-events-none fixed z-[60] rounded-xl ring-4 ring-[var(--accent-600)]/60 transition-all" style={{ top: box.top - 4, left: box.left - 4, width: box.width + 8, height: box.height + 8 }} />}
      <div role="dialog" aria-label={step.title} className="fixed z-[61] rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-xl" style={{ top, left, width }}>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent-600)]">
          {TEXT.step} {index + 1} {TEXT.of} {steps.length}
        </p>
        <p className="mt-1 font-bold text-slate-900">{step.title}</p>
        <p className="mt-1 text-slate-600">{step.body}</p>
        <div className="mt-3 flex items-center gap-2 text-xs font-semibold">
          <button type="button" onClick={() => finish("dismissAll")} className="text-slate-400 hover:text-slate-700">
            {TEXT.off}
          </button>
          <button type="button" onClick={() => finish("done")} className="ml-auto text-slate-500 hover:text-slate-800">
            {TEXT.skip}
          </button>
          <button type="button" onClick={() => (last ? finish("done") : setIndex(index + 1))} className="rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-white">
            {last ? TEXT.done : TEXT.next}
          </button>
        </div>
      </div>
    </>
  );
}
