"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ImagePlus, Mic, RotateCcw, Send, Square, UserRound } from "lucide-react";
import ChannelIcon from "@/components/support/inbox/ChannelIcon";
import { SETUP_TEXT as T } from "@/lib/support/ai-strings";

export type ArenaAccount = { id: string; name: string; channel: "FACEBOOK" | "WHATSAPP" };

type Bubble =
  | { from: "customer"; text: string; image?: string; voice?: boolean }
  | { from: "ai"; text: string; images: string[]; videos: string[]; handoff: string | null; guardrail: boolean; provider: string; model: string }
  | { from: "system"; text: string };

function readAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Phone-mockup sandbox (brief §4.3): same pipeline as live replies, nothing is sent to Meta. */
export default function SandboxChat({ account, isAdmin }: { account: ArenaAccount; isAdmin: boolean }) {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [providerReady, setProviderReady] = useState(true);
  const [recording, setRecording] = useState<MediaRecorder | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/support/arena?accountId=" + encodeURIComponent(account.id), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json) return;
        setSuggestions(json.suggestions ?? []);
        setProviderReady(Boolean(json.providerReady));
      });
    return () => {
      cancelled = true;
    };
  }, [account.id]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [bubbles, busy]);

  async function ask(next: Bubble[], extra: { image?: { mime: string; data: string }; voice?: boolean } = {}) {
    setBubbles(next);
    setBusy(true);
    const messages = next.filter((b) => b.from !== "system" && b.text).map((b) => ({ from: b.from, text: b.text }));
    const res = await fetch("/api/support/arena/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: account.id, messages, ...extra }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      toast.error(json.error || "The AI did not answer");
      setBubbles([...next, { from: "system", text: json.error || "The AI did not answer" }]);
      return;
    }
    if (json.kind === "pause") setBubbles([...next, { from: "system", text: `${T.pause}: ${json.note}` }]);
    else setBubbles([...next, { from: "ai", text: json.text, images: json.images ?? [], videos: json.videos ?? [], handoff: json.handoff, guardrail: Boolean(json.guardrail), provider: json.provider, model: json.model }]);
  }

  function sendText(value: string) {
    const v = value.trim();
    if (!v || busy) return;
    setText("");
    void ask([...bubbles, { from: "customer", text: v }]);
  }

  async function sendPhoto(file: File) {
    if (file.size > 4 * 1024 * 1024) return toast.error("Photos up to 4 MB");
    const data = await readAsBase64(file);
    const caption = text.trim();
    setText("");
    void ask([...bubbles, { from: "customer", text: caption, image: URL.createObjectURL(file) }], { image: { mime: file.type, data } });
  }

  async function toggleVoice() {
    if (recording) {
      recording.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(null);
        void ask([...bubbles, { from: "customer", text: "", voice: true }], { voice: true });
      };
      rec.start();
      setRecording(rec);
    } catch {
      toast.error("Microphone not available");
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-slate-100 bg-white px-3 pb-2 pt-1">
        <ChannelIcon channel={account.channel} size={22} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{account.name}</p>
          <p className="text-[10px] text-slate-500">{T.sandboxNote}</p>
        </div>
        <button type="button" onClick={() => setBubbles([])} title={T.clear} aria-label={T.clear} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100">
          <RotateCcw size={15} />
        </button>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-slate-50 px-3 py-3 text-[13px]">
        {!providerReady && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{T.noProvider}</p>}
        {bubbles.length === 0 && (
          <div className="pt-6 text-center">
            <p className="text-xs font-semibold text-slate-500">{T.tryAsking}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-1.5">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => sendText(s)} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-[var(--accent-600)]">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {bubbles.map((b, i) =>
          b.from === "system" ? (
            <p key={i} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {b.text}
            </p>
          ) : b.from === "customer" ? (
            <div key={i} className="ml-auto max-w-[80%] rounded-2xl rounded-tr-sm bg-[var(--accent-600)] px-3 py-2 text-white">
              {b.image && (
                // eslint-disable-next-line @next/next/no-img-element -- local preview of the uploaded photo
                <img src={b.image} alt="" className="mb-1 max-h-40 rounded-lg" />
              )}
              {b.voice && (
                <span className="flex items-center gap-1.5">
                  <Mic size={13} /> {T.voiceNote}
                </span>
              )}
              {b.text && <p className="whitespace-pre-wrap break-words">{b.text}</p>}
            </div>
          ) : (
            <div key={i} className="max-w-[85%] space-y-1">
              <div className="rounded-2xl rounded-tl-sm bg-white px-3 py-2 shadow-sm">
                <p className="whitespace-pre-wrap break-words">{b.text}</p>
              </div>
              {b.images.length > 0 && (
                <div className="flex gap-1">
                  {b.images.map((src) => (
                    // eslint-disable-next-line @next/next/no-img-element -- catalog photo links (https)
                    <img key={src} src={src} alt="" className="h-16 w-16 rounded-lg object-cover" referrerPolicy="no-referrer" />
                  ))}
                </div>
              )}
              {b.videos.map((src) => (
                <video key={src} src={src} controls preload="metadata" className="max-h-40 rounded-lg" />
              ))}
              {b.guardrail && <p className="text-[11px] text-amber-700">{T.guardrail}</p>}
              {b.handoff && (
                <p className="flex items-center gap-1 text-[11px] text-amber-700">
                  <UserRound size={11} /> {T.handoff}: {b.handoff}
                </p>
              )}
              {isAdmin && b.provider && <p className="text-[10px] text-slate-400">{b.provider} · {b.model}</p>}
            </div>
          ),
        )}
        {busy && <p className="text-xs text-slate-400">{T.thinking}</p>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendText(text);
        }}
        className="flex items-center gap-1.5 border-t border-slate-100 bg-white p-2"
      >
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void sendPhoto(f); e.target.value = ""; }} />
        <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} title={T.attachPhoto} aria-label={T.attachPhoto} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40">
          <ImagePlus size={17} />
        </button>
        <button type="button" disabled={busy} onClick={() => void toggleVoice()} title={recording ? T.stopRecording : T.recordVoice} aria-label={recording ? T.stopRecording : T.recordVoice} className={`rounded-full p-1.5 disabled:opacity-40 ${recording ? "bg-red-50 text-red-600" : "text-slate-500 hover:bg-slate-100"}`}>
          {recording ? <Square size={15} /> : <Mic size={17} />}
        </button>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder={T.typeAsCustomer} className="min-w-0 flex-1 rounded-full border border-slate-200 px-3 py-1.5 text-[13px]" />
        <button type="submit" disabled={busy || !text.trim()} aria-label={T.send} className="rounded-full bg-[var(--accent-600)] p-2 text-white disabled:opacity-40">
          <Send size={14} />
        </button>
      </form>
    </div>
  );
}
