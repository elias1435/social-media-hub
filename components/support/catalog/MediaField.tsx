"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Link2, Loader2, Video, X } from "lucide-react";
import { uploadCatalogMedia, type MediaKind } from "@/components/support/catalog/upload";

type Props = {
  kind: MediaKind;
  label: string;
  hint: string;
  max: number;
  value: string[];
  /** Receives an updater, because several uploads can finish while the form is being edited. */
  onChange: (update: (list: string[]) => string[]) => void;
  onBusy: (busy: boolean) => void;
};

export default function MediaField({ kind, label, hint, max, value, onChange, onBusy }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  // Closing the form stops the upload, so a late file never lands on the next item that is opened.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const full = value.length >= max;

  async function pick(files: File[]) {
    if (!files.length || progress) return;
    const room = max - value.length;
    if (files.length > room) toast.error(`Up to ${max} ${kind === "video" ? "videos" : "photos"} per item`);
    onBusy(true);
    for (const file of files.slice(0, room)) {
      if (!open.current) break;
      setProgress({ name: file.name, percent: 0 });
      try {
        const path = await uploadCatalogMedia(kind, file, (percent) => setProgress({ name: file.name, percent }));
        if (open.current) onChange((list) => [...list, path]);
      } catch (e) {
        if (open.current) toast.error(e instanceof Error ? e.message : "The upload failed. Try again.");
      }
    }
    setProgress(null);
    onBusy(false);
  }

  function addLink() {
    const url = (link ?? "").trim();
    if (!/^https:\/\/\S+$/i.test(url)) return toast.error("The link must start with https://");
    onChange((list) => (list.includes(url) ? list : [...list, url]));
    setLink(null);
  }

  const Icon = kind === "video" ? Video : ImagePlus;
  return (
    <div
      role="group"
      aria-label={label}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!full) void pick([...e.dataTransfer.files]);
      }}
    >
      <p className="font-semibold">{label}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {value.map((src) => (
          <div key={src} className={`relative h-24 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${kind === "video" ? "w-40" : "w-24"}`}>
            {kind === "video" ? (
              <video src={src} controls preload="metadata" className="h-full w-full object-contain" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- uploaded file or owner-provided external URL
              <img src={src} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            )}
            <button type="button" onClick={() => onChange((list) => list.filter((x) => x !== src))} aria-label={`Remove ${kind === "video" ? "video" : "photo"}`} className="absolute right-1 top-1 rounded-full bg-slate-900/70 p-1 text-white hover:bg-red-600">
              <X size={14} />
            </button>
          </div>
        ))}
        {!full && (
          <button type="button" disabled={Boolean(progress)} onClick={() => input.current?.click()} className="flex h-24 w-40 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 text-xs font-semibold text-slate-600 hover:border-[var(--accent-600)] disabled:opacity-70">
            {progress ? <Loader2 size={18} className="animate-spin" /> : <Icon size={18} />}
            <span className="max-w-full truncate">{progress ? `${progress.percent}% ${progress.name}` : kind === "video" ? "Upload video" : "Upload photos"}</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" hidden multiple={max > 1} accept={kind === "video" ? "video/mp4,.mp4" : "image/*"} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void pick(files); }} />
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
      {kind === "image" && !full && (link === null ? (
        <button type="button" onClick={() => setLink("")} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-700)]"><Link2 size={13} /> Use a photo link instead</button>
      ) : (
        <div className="mt-1 flex gap-2">
          <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} placeholder="https://…" aria-label="Photo link" className="min-w-0 flex-1 rounded-lg border border-slate-200 p-2 text-sm" />
          <button type="button" onClick={addLink} className="rounded-lg border border-slate-200 px-3 text-xs font-semibold">Add</button>
        </div>
      ))}
    </div>
  );
}
