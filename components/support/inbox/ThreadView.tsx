"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Bookmark, Bot, Clock, FileText, ImageOff, Info, Paperclip, Send, Smile, X } from "lucide-react";
import { useModuleOn } from "@/components/layout/ModulesContext";
import type { StringKey } from "@/lib/support/strings";
import ChannelIcon from "./ChannelIcon";
import ImageLightbox, { type LightboxImage } from "./ImageLightbox";
import { EmptyState } from "./ConversationList";
import { usePolling } from "../usePolling";
import { displayName, type Conversation, type Message } from "./types";

const EMOJIS = ["😀", "😊", "😍", "🙏", "👍", "👌", "🎉", "❤️", "✅", "📦", "🚚", "💳", "📞", "⏰", "😢", "🙂"];
const WINDOW_MS = 24 * 3600 * 1000;

type SavedReply = { id: string; title: string; body: string; shortcut: string | null };
type Template = { name: string; language: string; category: string; body: string; params: number };

function remaining(lastInboundAt: string | null, now: number) {
  if (!lastInboundAt) return 0;
  return new Date(lastInboundAt).getTime() + WINDOW_MS - now;
}

function fmtLeft(ms: number) {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function MediaImage({ src, alt, unavailable, openLabel, onOpen }: { src: string; alt: string; unavailable: string; openLabel: string; onOpen: (src: string) => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <p className="mb-1.5 flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-500"><ImageOff size={15} /> {unavailable}</p>;
  return (
    <button type="button" onClick={() => onOpen(src)} aria-label={openLabel} className="mb-1.5 block cursor-zoom-in rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-600)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- streamed through our auth-checked media proxy */}
      <img src={src} alt={alt} loading="lazy" className="max-h-64 rounded-lg bg-slate-100 object-contain" onError={() => setFailed(true)} />
    </button>
  );
}

function Bubble({ m, t, quoted, onOpenImage }: { m: Message; t: (k: StringKey) => string; quoted?: Message; onOpenImage: (src: string) => void }) {
  const inbound = m.direction === "IN";
  const who =
    m.senderType === "AI" ? t("fromAi") : m.senderType === "STAFF" ? m.senderName || "Staff" : m.senderType === "PHONE" ? t("fromPhone") : m.senderType === "SYSTEM" ? t("fromSystem") : null;
  const tone = inbound ? "rounded-tl-md bg-white border border-slate-200" : m.senderType === "AI" ? "rounded-tr-md bg-violet-50 border border-violet-200" : m.senderType === "PHONE" ? "rounded-tr-md bg-amber-50 border border-amber-200" : "rounded-tr-md bg-[var(--accent-50)] border border-[var(--accent-100)]";
  return (
    <div className={`flex ${inbound ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm text-slate-800 shadow-sm sm:max-w-[70%] ${tone}`} title={m.ai ? `${m.ai.provider ?? ""} · ${m.ai.model ?? ""}` : undefined}>
        {quoted && (
          <div className="mb-2 border-l-2 border-slate-300 pl-2 text-xs text-slate-500">
            <p className="line-clamp-2">{quoted.body || "[" + quoted.type + "]"}</p>
          </div>
        )}
        {m.attachments.map((a) => {
          const src = `/api/support/media/${m.id}/${a.index}`;
          if (a.kind === "image" || a.kind === "sticker")
            return (
              <MediaImage key={a.index} src={src} alt={a.name || "image"} unavailable={t("mediaUnavailable")} openLabel={t("openImage")} onOpen={onOpenImage} />
            );
          if (a.kind === "audio") return <audio key={a.index} controls preload="none" src={src} className="mb-1.5 max-w-full" />;
          if (a.kind === "video") return <video key={a.index} controls preload="none" src={src} className="mb-1.5 max-h-64 max-w-full rounded-lg" />;
          if (a.kind === "location") return <p key={a.index} className="mb-1 text-xs">📍 {a.name}</p>;
          return (
            <a key={a.index} href={src} className="mb-1.5 flex items-center gap-2 rounded-lg bg-white/70 px-2 py-1.5 text-xs font-medium underline-offset-2 hover:underline">
              <FileText size={15} /> {a.name || a.kind}
            </a>
          );
        })}
        {m.body && <p className="whitespace-pre-wrap break-words" style={{ overflowWrap: "anywhere" }}>{m.body}</p>}
        {!m.body && !m.attachments.length && <p className="italic text-slate-500">[{m.type}]</p>}
        <p className="mt-1 flex justify-end gap-1 text-[10px] text-slate-500">
          {who && <span className="font-semibold">{who} ·</span>}
          <span>{new Date(m.timestamp).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>
          {!inbound && m.status && <span>· {m.status}</span>}
        </p>
        {m.error && <p className="mt-1 text-[11px] text-red-700">{m.error}</p>}
      </div>
    </div>
  );
}

// Render with key={conversation.id} so state resets per conversation.
export default function ThreadView({
  t,
  conversation,
  canReply,
  onBack,
  onShowDetails,
  onChanged,
}: {
  t: (k: StringKey) => string;
  conversation: Conversation | null;
  canReply: boolean;
  onBack: () => void;
  onShowDetails: () => void;
  onChanged: () => void;
}) {
  const id = conversation?.id ?? "";
  const aiModuleOn = useModuleOn("ai_care");
  const [messages, setMessages] = useState<Message[]>([]);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const images = useMemo<LightboxImage[]>(
    () => messages.flatMap((m) => m.attachments.filter((a) => a.kind === "image" || a.kind === "sticker").map((a) => ({ src: `/api/support/media/${m.id}/${a.index}`, alt: a.name || "image" }))),
    [messages],
  );
  const openImage = useCallback((src: string) => setLightbox(Math.max(0, images.findIndex((i) => i.src === src))), [images]);
  const [hasMore, setHasMore] = useState(false);
  const [meta, setMeta] = useState<{ lastInboundAt: string | null; aiEnabled: boolean; aiPausedReason: string | null; aiTyping: boolean } | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"emoji" | "saved" | "template" | null>(null);
  const [saved, setSaved] = useState<SavedReply[]>([]);
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [template, setTemplate] = useState<Template | null>(null);
  const [params, setParams] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const loadedFor = useRef("");

  const load = useCallback(async () => {
    if (!id) return;
    const last = loadedFor.current === id ? messages[messages.length - 1] : undefined;
    const url = `/api/support/conversations/${id}/messages` + (last ? "?after=" + encodeURIComponent(last.timestamp) : "");
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return false;
    const json = await res.json();
    if (loadedFor.current !== id) {
      loadedFor.current = id;
      setMessages(json.messages);
      setHasMore(json.hasMore);
      stick.current = true;
    } else if (json.messages.length) {
      setMessages((old) => {
        const seen = new Set(old.map((m) => m.id));
        const fresh = (json.messages as Message[]).filter((m) => !seen.has(m.id));
        const updated = old.map((m) => (json.messages as Message[]).find((n) => n.id === m.id) ?? m);
        return fresh.length || updated.some((m, i) => m !== old[i]) ? [...updated, ...fresh] : old;
      });
    }
    setMeta(json.conversation);
    if (json.conversation.unreadCount > 0 && document.visibilityState === "visible") {
      void fetch(`/api/support/conversations/${id}/read`, { method: "POST" }).then(onChanged);
    }
    return true;
  }, [id, messages, onChanged]);

  usePolling(load, 4500, Boolean(id));

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const byExternal = useMemo(() => new Map(messages.filter((m) => m.externalId).map((m) => [m.externalId!, m])), [messages]);

  async function loadOlder() {
    if (!messages.length) return;
    const res = await fetch(`/api/support/conversations/${id}/messages?before=${encodeURIComponent(messages[0].timestamp)}`, { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    stick.current = false;
    setMessages((old) => [...(json.messages as Message[]).filter((m) => !old.some((o) => o.id === m.id)), ...old]);
    setHasMore(json.hasMore);
  }

  async function openSaved() {
    setPanel(panel === "saved" ? null : "saved");
    const res = await fetch("/api/support/saved-replies", { cache: "no-store" });
    if (res.ok) setSaved((await res.json()).replies);
  }

  async function saveCurrent() {
    const body = text.trim();
    if (!body) return;
    const title = window.prompt("Title for this saved reply", body.slice(0, 40));
    if (!title) return;
    const res = await fetch("/api/support/saved-replies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, body }) });
    if (res.ok) {
      const { reply } = await res.json();
      setSaved((s) => [...s, reply]);
      toast.success("Saved reply added");
    } else toast.error("Could not save the reply");
  }

  async function openTemplates() {
    setPanel("template");
    if (templates) return;
    const res = await fetch(`/api/support/conversations/${id}/templates`, { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Could not load templates");
      setTemplates([]);
    } else setTemplates(json.templates);
  }

  async function toggleAi() {
    if (!meta) return;
    const next = !(meta.aiEnabled && !meta.aiPausedReason);
    const res = await fetch(`/api/support/conversations/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aiEnabled: next }) });
    if (!res.ok) return toast.error("Could not change the AI switch");
    setMeta({ ...meta, aiEnabled: next, aiPausedReason: null });
    toast.message(next ? t("aiOn") : t("aiOff"), { description: t("aiPhase2") });
    onChanged();
  }

  async function send() {
    if (busy || !conversation) return;
    let init: RequestInit;
    if (template) {
      const preview = template.body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] || `{{${n}}}`);
      init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template: { name: template.name, language: template.language, params, preview } }) };
    } else if (file) {
      const form = new FormData();
      form.set("file", file);
      if (text.trim()) form.set("caption", text.trim());
      init = { method: "POST", body: form };
    } else {
      if (!text.trim()) return;
      init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) };
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/support/conversations/${id}/messages`, init);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.code === "META_APP_REVIEW_REQUIRED" ? "Meta blocked this reply. Reconnect this Page under Facebook Pages so it picks up the approved messaging permission, then try again." : json.error || "Message was not sent");
        return;
      }
      setText("");
      setFile(null);
      setTemplate(null);
      setParams([]);
      setPanel(null);
      stick.current = true;
      await load();
      onChanged();
    } catch {
      toast.error("Network error: the message was not confirmed. Check the thread before retrying.");
    } finally {
      setBusy(false);
    }
  }

  if (!conversation) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-slate-100 p-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-200 font-bold text-slate-500">?</span>
          <div>
            <p className="font-semibold text-slate-900">{t("noChatSelected")}</p>
            <p className="text-xs text-slate-500">{t("pickChat")}</p>
          </div>
        </div>
        <EmptyState title={t("noChats")} hint={t("noChatsHint")} />
      </div>
    );
  }

  const left = remaining(meta?.lastInboundAt ?? conversation.lastInboundAt, now);
  const open = left > 0;
  const aiActive = Boolean(meta ? meta.aiEnabled && !meta.aiPausedReason : conversation.aiEnabled && !conversation.aiPausedReason);
  const name = displayName(conversation);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {lightbox !== null && images[lightbox] && <ImageLightbox images={images} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} t={t} />}
      <div className="flex items-center gap-3 border-b border-slate-100 p-3 sm:p-4">
        <button type="button" onClick={onBack} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label={t("back")}>
          <ArrowLeft size={18} />
        </button>
        <span className="relative">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-600">{name.replace(/^\+/, "").charAt(0).toUpperCase()}</span>
          <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-0.5"><ChannelIcon channel={conversation.channel} size={14} /></span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-900">{name}</p>
          <p className={`flex items-center gap-1 truncate text-xs ${open ? "text-green-700" : "text-amber-700"}`}>
            <Clock size={12} className="shrink-0" /> <span className="truncate">{open ? `${t("windowOpen")} · ${fmtLeft(left)} ${t("windowLeft")}` : t("windowClosed")} · {conversation.accountName}</span>
          </p>
        </div>
        {canReply && aiModuleOn && (
          <button
            type="button"
            onClick={() => void toggleAi()}
            title={(() => {
              const reason = meta?.aiPausedReason || conversation.aiPausedReason;
              const key = ("pause_" + reason) as StringKey;
              return reason && !aiActive ? `${t(key) || reason}. ${t("aiPhase2")}` : t("aiPhase2");
            })()}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${aiActive ? "bg-green-50 text-green-700 ring-1 ring-green-200" : "bg-slate-100 text-slate-600"}`}
          >
            <Bot size={14} /> {aiActive ? t("aiOn") : meta?.aiPausedReason || conversation.aiPausedReason ? t("aiPaused") : t("aiOff")}
          </button>
        )}
        <button type="button" onClick={onShowDetails} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 xl:hidden" aria-label={t("details")}>
          <Info size={18} />
        </button>
      </div>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-slate-50/70 p-3 sm:p-5"
      >
        {hasMore && (
          <button type="button" onClick={() => void loadOlder()} className="mx-auto block rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-sm">
            {t("loadOlder")}
          </button>
        )}
        {messages.map((m) => (
          <Bubble key={m.id} m={m} t={t} quoted={m.replyToExternalId ? byExternal.get(m.replyToExternalId) : undefined} onOpenImage={openImage} />
        ))}
        {meta?.aiTyping && <p className="text-xs italic text-violet-600">{t("aiTyping")}</p>}
      </div>

      {canReply ? (
        <div className="relative border-t border-slate-100 p-3">
          {panel === "emoji" && (
            <div className="absolute bottom-full left-3 mb-2 grid grid-cols-8 gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
              {EMOJIS.map((e) => (
                <button key={e} type="button" className="rounded p-1 text-lg hover:bg-slate-100" onClick={() => setText((v) => v + e)}>
                  {e}
                </button>
              ))}
            </div>
          )}
          {panel === "saved" && (
            <div className="absolute bottom-full left-3 right-3 mb-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 text-sm shadow-lg">
              {saved.length === 0 && <p className="p-2 text-xs text-slate-500">{t("noSavedReplies")}</p>}
              {saved.map((r) => (
                <button key={r.id} type="button" onClick={() => { setText(r.body); setPanel(null); }} className="block w-full rounded-lg p-2 text-left hover:bg-slate-50">
                  <span className="font-semibold">{r.title}</span>
                  <span className="block truncate text-xs text-slate-500">{r.body}</span>
                </button>
              ))}
              {text.trim() && (
                <button type="button" onClick={() => void saveCurrent()} className="mt-1 w-full rounded-lg border border-dashed border-slate-300 p-2 text-xs font-semibold text-slate-600">
                  + {t("saveAsReply")}
                </button>
              )}
            </div>
          )}
          {panel === "template" && (
            <div className="mb-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <div className="mb-2 flex items-center justify-between">
                <p className="font-semibold">{t("chooseTemplate")}</p>
                <button type="button" onClick={() => { setPanel(null); setTemplate(null); }} aria-label="Close"><X size={16} /></button>
              </div>
              {templates === null ? <p className="text-xs text-slate-500">…</p> : templates.length === 0 ? <p className="text-xs text-slate-500">{t("noTemplates")}</p> : (
                <select className="w-full rounded-lg border border-slate-200 p-2 text-sm" value={template ? template.name + "|" + template.language : ""} onChange={(e) => { const tpl = templates.find((x) => x.name + "|" + x.language === e.target.value) ?? null; setTemplate(tpl); setParams(tpl ? Array(tpl.params).fill("") : []); }}>
                  <option value="">—</option>
                  {templates.map((x) => <option key={x.name + x.language} value={x.name + "|" + x.language}>{x.name} ({x.language})</option>)}
                </select>
              )}
              {template && (
                <div className="mt-2 space-y-2">
                  <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-xs text-slate-700">{template.body}</p>
                  {params.map((p, i) => (
                    <input key={i} value={p} onChange={(e) => setParams((old) => old.map((v, j) => (j === i ? e.target.value : v)))} placeholder={`{{${i + 1}}}`} className="w-full rounded-lg border border-slate-200 p-2 text-xs" />
                  ))}
                </div>
              )}
            </div>
          )}
          {!open && (
            <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {conversation.channel === "WHATSAPP" ? t("windowClosedWa") : t("windowClosedMeta")}
              {conversation.channel === "WHATSAPP" && panel !== "template" && (
                <button type="button" onClick={() => void openTemplates()} className="ml-2 font-semibold underline">{t("sendTemplate")}</button>
              )}
            </p>
          )}
          {file && (
            <p className="mb-2 flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs">
              <Paperclip size={13} /> <span className="truncate">{file.name}</span>
              <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="ml-auto"><X size={14} /></button>
            </p>
          )}
          <div className="flex items-end gap-1.5">
            <button type="button" disabled={!open} title={t("emoji")} onClick={() => setPanel(panel === "emoji" ? null : "emoji")} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"><Smile size={19} /></button>
            <button type="button" disabled={!open} title={t("attach")} onClick={() => fileInput.current?.click()} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"><Paperclip size={19} /></button>
            <button type="button" disabled={!open} title={t("savedReplies")} onClick={() => void openSaved()} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"><Bookmark size={19} /></button>
            <input ref={fileInput} type="file" hidden accept="image/*,audio/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx" onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > 8 * 1024 * 1024) toast.error("Files can be up to 8 MB"); else setFile(f ?? null); e.target.value = ""; }} />
            <textarea
              rows={1}
              value={text}
              disabled={!open || busy}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder={template ? "" : t("typeReply")}
              className="max-h-36 min-h-[42px] flex-1 resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[var(--accent-600)] disabled:bg-slate-50"
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={busy || (template ? params.some((p) => !p.trim()) : !open || (!text.trim() && !file))}
              className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-600)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-700)] disabled:opacity-50"
            >
              <Send size={16} /> <span className="hidden sm:inline">{busy ? t("sending") : template ? t("sendTemplate") : t("send")}</span>
            </button>
          </div>
        </div>
      ) : (
        <p className="border-t border-slate-100 p-4 text-xs text-slate-500">{t("readOnly")}</p>
      )}
    </div>
  );
}
