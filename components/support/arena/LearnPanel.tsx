"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { BookOpen, Check, MessageSquareQuote, X } from "lucide-react";
import { SETUP_TEXT as T } from "@/lib/support/ai-strings";

type Suggestion = { id: string; kind: "FAQ" | "PROFILE" | "STYLE"; field: string | null; question: string | null; value: string; conversationId: string | null };
type Style = { customer: string; reply: string };

function SuggestionCard({ s, onDone }: { s: Suggestion; onDone: () => void }) {
  const [question, setQuestion] = useState(s.question ?? "");
  const [value, setValue] = useState(s.value);
  const [busy, setBusy] = useState(false);
  async function review(action: "approve" | "reject") {
    setBusy(true);
    const res = await fetch("/api/support/knowledge/" + s.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, question, value }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error || "Could not save");
    onDone();
  }
  const label = s.kind === "PROFILE" ? `${T.kinds.PROFILE}: ${s.field}` : T.kinds[s.kind];
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-center gap-2 text-xs">
        <span className="rounded-full bg-[var(--accent-50)] px-2 py-0.5 font-semibold text-[var(--accent-700)]">{label}</span>
        {s.conversationId && (
          <Link href={"/support/inbox?c=" + encodeURIComponent(s.conversationId)} className="ml-auto text-slate-500 hover:underline">
            {T.openChat}
          </Link>
        )}
      </div>
      {s.kind !== "PROFILE" && (
        <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={1} aria-label={s.kind === "STYLE" ? "Customer" : "Question"} className="mt-2 w-full resize-y rounded-lg border border-slate-200 p-2 text-xs text-slate-600" />
      )}
      <textarea value={value} onChange={(e) => setValue(e.target.value)} rows={2} aria-label={s.kind === "STYLE" ? "Team reply" : "Answer"} className="mt-1.5 w-full resize-y rounded-lg border border-slate-200 p-2 text-sm" />
      <div className="mt-2 flex justify-end gap-2 text-xs font-semibold">
        <button type="button" disabled={busy} onClick={() => void review("reject")} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40">
          <X size={13} /> {T.reject}
        </button>
        <button type="button" disabled={busy} onClick={() => void review("approve")} className="flex items-center gap-1 rounded-lg bg-[var(--accent-600)] px-2.5 py-1.5 text-white disabled:opacity-40">
          <Check size={13} /> {T.approve}
        </button>
      </div>
    </div>
  );
}

/** "Learn from chats" (brief §4.3, spec §6 knowledge-suggestions): reviewable facts and reply-style examples. */
export default function LearnPanel({ scope, onChanged }: { scope: string; onChanged?: () => void }) {
  const [pending, setPending] = useState<Suggestion[]>([]);
  const [styles, setStyles] = useState<Style[]>([]);
  const [days, setDays] = useState(30);
  const [scanning, setScanning] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/support/knowledge?scope=" + encodeURIComponent(scope), { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setPending(json.suggestions);
    setStyles(json.styleExamples);
  }, [scope]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function scan() {
    setScanning(true);
    const res = await fetch("/api/support/knowledge/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, days }) });
    const json = await res.json().catch(() => ({}));
    setScanning(false);
    if (!res.ok) return toast.error(json.error || "Could not read chats");
    toast.success(json.exchanges ? `Read ${json.exchanges} team replies, ${json.added} new suggestions` : "No team replies found in this period");
    void load();
  }

  async function removeStyle(index: number) {
    const res = await fetch(`/api/support/knowledge?scope=${encodeURIComponent(scope)}&styleIndex=${index}`, { method: "DELETE" });
    if (res.ok) void load();
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto">
      <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
        <p className="text-slate-600">{T.learnIntro}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            {T.days}
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-slate-200 p-1.5 text-xs">
              {[7, 30, 90].map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={scanning} onClick={() => void scan()} className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            <BookOpen size={13} /> {scanning ? T.scanning : T.scan}
          </button>
        </div>
      </div>
      <section>
        <h3 className="mb-2 text-sm font-bold">
          {T.pendingTitle} {pending.length > 0 && <span className="text-[var(--accent-600)]">({pending.length})</span>}
        </h3>
        {pending.length === 0 ? (
          <p className="text-xs text-slate-500">{T.noPending}</p>
        ) : (
          <div className="space-y-2">
            {pending.map((s) => (
              <SuggestionCard
                key={s.id}
                s={s}
                onDone={() => {
                  void load();
                  onChanged?.();
                }}
              />
            ))}
          </div>
        )}
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <h3 className="flex items-center gap-1.5 text-sm font-bold">
          <MessageSquareQuote size={15} className="text-[var(--accent-600)]" /> {T.styleTitle}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">{T.styleHint}</p>
        {styles.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">{T.noStyle}</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 text-xs">
            {styles.map((s, i) => (
              <li key={i} className="flex gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-slate-500">“{s.customer}”</span>
                  <span className="block text-slate-800">→ {s.reply}</span>
                </span>
                <button type="button" onClick={() => void removeStyle(i)} className="shrink-0 text-slate-400 hover:text-red-600">
                  {T.remove}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
