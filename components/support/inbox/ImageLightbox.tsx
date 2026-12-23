"use client";
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import type { StringKey } from "@/lib/support/strings";

export type LightboxImage = { src: string; alt: string };

// Full-screen image viewer for chat photos. Uses a native <dialog> so Escape, focus and the backdrop work as expected.
export default function ImageLightbox({
  images,
  index,
  onIndex,
  onClose,
  t,
}: {
  images: LightboxImage[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  t: (k: StringKey) => string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const image = images[index];
  const hasPrev = index > 0;
  const hasNext = index < images.length - 1;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowLeft" && hasPrev) onIndex(index - 1);
      if (e.key === "ArrowRight" && hasNext) onIndex(index + 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, hasPrev, hasNext, onIndex]);

  if (!image) return null;
  const btn = "flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";
  return (
    <dialog
      ref={ref}
      aria-label={t("imageViewer")}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/90 p-0 backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col" onClick={(e) => e.target === e.currentTarget && ref.current?.close()}>
        <div className="flex items-center justify-between gap-2 p-3 text-sm text-white/80">
          <span>{images.length > 1 ? `${index + 1} / ${images.length}` : ""}</span>
          <div className="flex gap-2">
            <a href={image.src} download className={btn} aria-label={t("downloadImage")} title={t("downloadImage")}>
              <Download size={18} />
            </a>
            <button type="button" autoFocus onClick={() => ref.current?.close()} className={btn} aria-label={t("closeViewer")} title={t("closeViewer")}>
              <X size={20} />
            </button>
          </div>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4 sm:px-16" onClick={(e) => e.target === e.currentTarget && ref.current?.close()}>
          {/* eslint-disable-next-line @next/next/no-img-element -- streamed through our auth-checked media proxy */}
          <img src={image.src} alt={image.alt} className="max-h-full max-w-full select-none rounded-lg object-contain shadow-2xl" />
          {hasPrev && (
            <button type="button" onClick={() => onIndex(index - 1)} className={btn + " absolute left-2 top-1/2 -translate-y-1/2 sm:left-4"} aria-label={t("previousImage")}>
              <ChevronLeft size={22} />
            </button>
          )}
          {hasNext && (
            <button type="button" onClick={() => onIndex(index + 1)} className={btn + " absolute right-2 top-1/2 -translate-y-1/2 sm:right-4"} aria-label={t("nextImage")}>
              <ChevronRight size={22} />
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
