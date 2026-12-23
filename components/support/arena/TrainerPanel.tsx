"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CircleCheck, Circle, Paperclip, Pencil, RotateCcw, Send, Sparkles, X } from "lucide-react";
import { SETUP_TEXT as T } from "@/lib/support/ai-strings";

type Msg = { id: string; role: "owner" | "assistant"; body: string };
export type ChecklistItem = { key: string; done: boolean; value: string };
type Attachment = { name: string; mime: string; data?: string; text?: string };

const MAX_FILE = 8 * 1024 * 1024;

function readFile(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    const isText = /^text\//.test(file.type) || /\.(csv|txt|md)$/i.test(file.name);
    r.onload = () => resolve(isText ? { name: file.name, mime: file.type || "text/plain", text: String(r.result) } : { name: file.name, mime: file.type, data: String(r.result).split(",")[1] ?? "" });
    r.onerror = () => reject(r.error);
    if (isText) r.readAsText(file);
    else r.readAsDataURL(file);
  });
}

export function KnowledgeCard({ items, onEdit }: { items: ChecklistItem[]; onEdit: (key: string) => void }) {
  const done = items.filter((i) => i.done).length;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between text-sm">
        <p className="flex items-center gap-1.5 font-semibold">
          <Sparkles size={15} className="text-[var(--accent-600)]" /> {T.knows}
        </p>
        <span className="text-xs font-semibold text-slate-500">
          {done}/{items.length}
        </span>
      </div>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2">
        {items.map((i) => (
          <li key={i.key} className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-slate-50">
            {i.done ? <CircleCheck size={15} className="shrink-0 text-green-600" /> : <Circle size={15} className="shrink-0 text-slate-300" />}
            <span className="min-w-0 flex-1">
              <span className="font-medium text-slate-800">{T.checklist[i.key] ?? i.key}</span>
              <span className={`block truncate ${i.done ? "text-slate-500" : "text-amber-700"}`}>{i.done ? i.value || "✓" : T.missing}</span>
            </span>
            <button type="button" onClick={() => onEdit(i.key)} title={T.edit} aria-label={`${T.edit} ${T.checklist[i.key] ?? i.key}`} className="rounded p-1 text-slate-400 hover:text-[var(--accent-600)]">
              <Pencil size={12} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "AI Assistant" trainer chat (brief §4.3): the owner writes facts, the assistant saves them and asks for what is missing. */
export default function TrainerPanel({ scope, onChecklist }: { scope: string; onChecklist?: (items: ChecklistItem[]) => void }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/support/trainer?scope=" + encodeURIComponent(scope), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json) return;
        setMessages(json.messages);
        setChecklist(json.checklist.items);
        onChecklist?.(json.checklist.items);
      });
    return () => {
      cancelled = true;
    };
  }, [scope, onChecklist]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy || (!text.trim() && !file)) return;
    const body = text.trim();
    setMessages((m) => [...m, { id: "local-" + Date.now(), role: "owner", body: body + (file ? `\n[attached: ${file.name}]` : "") }]);
    setText("");
    setBusy(true);
    const payload = { scope, text: body, file: file ? (file.text != null ? { name: file.name, text: file.text } : { name: file.name, mime: file.mime, data: file.data }) : undefined };
    setFile(null);
    const res = await fetch("/api/support/trainer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      toast.error(json.error || "The assistant did not answer");
      return;
    }
    setMessages((m) => [...m, { id: "reply-" + Date.now(), role: "assistant", body: json.reply }]);
    setChecklist(json.checklist.items);
    onChecklist?.(json.checklist.items);
    if (json.changes?.length) toast.success("Saved: " + json.changes.map((c: { summary: string }) => c.summary).join("; ").slice(0, 120));
  }

  async function startOver() {
    if (!window.confirm(T.startOverConfirm)) return;
    const res = await fetch("/api/support/trainer?scope=" + encodeURIComponent(scope), { method: "DELETE" });
    if (res.ok) setMessages([]);
  }

  async function pick(f: File) {
    if (f.size > MAX_FILE) return toast.error("Files up to 8 MB");
    if (!/^(application\/pdf|image\/(jpeg|png|webp|gif)|text\/.*)$/.test(f.type) && !/\.(csv|txt|md)$/i.test(f.name)) return toast.error("Attach a PDF, a photo or a text/CSV file");
    setFile(await readFile(f));
  }

  function edit(key: string) {
    setText(T.askFor[key] ?? "");
    input.current?.focus();
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <KnowledgeCard items={checklist} onEdit={edit} />
      <div ref={scroller} className="min-h-[260px] flex-1 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3 text-sm lg:min-h-0">
        <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3 py-2 shadow-sm">{T.trainerIntro}</div>
        {messages.map((m) => (
          <div key={m.id} className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 ${m.role === "owner" ? "ml-auto rounded-tr-sm bg-[var(--accent-600)] text-white" : "rounded-tl-sm bg-white shadow-sm"}`}>
            {m.body}
          </div>
        ))}
        {busy && <p className="text-xs text-slate-400">{T.thinking}</p>}
      </div>
      <form onSubmit={send} className="rounded-xl border border-slate-200 bg-white p-2">
        {file && (
          <span className="mb-1.5 inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs">
            <Paperclip size={12} /> {file.name}
            <button type="button" onClick={() => setFile(null)} aria-label="Remove file">
              <X size={12} />
            </button>
          </span>
        )}
        <textarea
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={2}
          maxLength={4000}
          placeholder={T.trainerPlaceholder}
          className="w-full resize-none border-0 p-1 text-sm outline-none"
        />
        <div className="flex items-center gap-2">
          <input ref={fileInput} type="file" hidden accept="application/pdf,image/jpeg,image/png,image/webp,image/gif,text/plain,text/csv,.csv,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ""; }} />
          <button type="button" onClick={() => fileInput.current?.click()} title={T.attachFile} aria-label={T.attachFile} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <Paperclip size={16} />
          </button>
          <button type="button" onClick={() => void startOver()} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100">
            <RotateCcw size={12} /> {T.startOver}
          </button>
          <button type="submit" disabled={busy || (!text.trim() && !file)} className="ml-auto flex items-center gap-1.5 rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
            <Send size={14} /> {T.send}
          </button>
        </div>
      </form>
    </div>
  );
}
