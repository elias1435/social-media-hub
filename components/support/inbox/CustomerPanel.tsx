"use client";
import { useModuleOn } from "@/components/layout/ModulesContext";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ExternalLink, Phone, Plus, X } from "lucide-react";
import type { StringKey } from "@/lib/support/strings";
import ChannelIcon, { channelLabel } from "./ChannelIcon";
import { EmptyState, tagTone } from "./ConversationList";
import CustomerExtras from "./CustomerExtras";
import { displayName, type ConversationDetail, type Tag } from "./types";

type Assignee = { id: string; name: string };

// Render with key={conversationId} so state resets per conversation.
export default function CustomerPanel({
  t,
  conversationId,
  canReply,
  onBack,
  onChanged,
}: {
  t: (k: StringKey) => string;
  conversationId: string;
  canReply: boolean;
  onBack: () => void;
  onChanged: () => void;
}) {
  const callsOn = useModuleOn("calls");
  const [conv, setConv] = useState<ConversationDetail | null>(null);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [contact, setContact] = useState({ contactName: "", contactPhone: "", contactAddress: "" });
  const [callState, setCallState] = useState<"NOT_SET_UP" | "OFF" | "SAVED">("NOT_SET_UP");
  useEffect(() => {
    if (!callsOn) return;
    let cancelled = false;
    void fetch("/api/support/call-settings/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!cancelled && j?.state) setCallState(j.state);
      });
    return () => {
      cancelled = true;
    };
  }, [callsOn]);
  const callHint = t(callState === "SAVED" ? "callSaved" : callState === "OFF" ? "callOff" : "callLater");
  const [note, setNote] = useState("");
  const [newTag, setNewTag] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!conversationId) return;
    const res = await fetch(`/api/support/conversations/${conversationId}`, { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setConv(json.conversation);
    setAssignees(json.assignees);
    setAllTags(json.tags);
    setContact({ contactName: json.conversation.contactName ?? "", contactPhone: json.conversation.contactPhone ?? "", contactAddress: json.conversation.contactAddress ?? "" });
  }, [conversationId]);

  useEffect(() => {
    // Initial fetch of the customer details for this conversation.
    let cancelled = false;
    void (async () => {
      if (!cancelled) await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function patch(data: Record<string, unknown>, success?: string) {
    if (!canReply || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/support/conversations/${conversationId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Update failed");
      setConv((old) => (old ? { ...old, ...json.conversation } : json.conversation));
      if (success) toast.success(success);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function addNote() {
    if (!note.trim()) return;
    setBusy(true);
    const res = await fetch(`/api/support/conversations/${conversationId}/notes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: note }) });
    setBusy(false);
    if (!res.ok) return toast.error("Could not add the note");
    setNote("");
    await load();
  }

  async function addTag() {
    const name = newTag.trim();
    if (!name || !conv) return;
    const res = await fetch("/api/support/tags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(json.error || "Could not create the tag");
    setNewTag("");
    setAllTags((tags) => (tags.some((x) => x.id === json.tag.id) ? tags : [...tags, json.tag]));
    if (!conv.tags.some((x) => x.id === json.tag.id)) await patch({ tagIds: [...conv.tags.map((x) => x.id), json.tag.id] });
  }

  if (!conversationId) return <EmptyState title={t("noChats")} hint={t("noChatsHint")} />;
  if (!conv) return <p className="p-5 text-sm text-slate-500">…</p>;

  const name = displayName(conv);
  const label = "mt-1 block w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm disabled:bg-slate-50";
  const unusedTags = allTags.filter((x) => !conv.tags.some((c) => c.id === x.id));

  return (
    <div className="h-full space-y-5 overflow-y-auto p-4 text-sm">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-xs font-semibold text-slate-600 xl:hidden">
        <ArrowLeft size={15} /> {t("back")}
      </button>
      <div className="flex flex-col items-center text-center">
        {conv.contactAvatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Meta profile pictures come from changing CDN hosts.
          <img src={conv.contactAvatarUrl} alt="" className="h-16 w-16 rounded-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-200 text-xl font-bold text-slate-600">{name.replace(/^\+/, "").charAt(0).toUpperCase()}</span>
        )}
        <p className="mt-2 font-semibold text-slate-900">{name}</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
          <ChannelIcon channel={conv.channel} size={14} /> {channelLabel[conv.channel]} · {conv.accountName}
        </p>
        <div className="mt-3 flex gap-2">
          {conv.contactProfileUrl && (
            <a href={conv.contactProfileUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold">
              <ExternalLink size={13} /> {t("profile")}
            </a>
          )}
          {callsOn && <button type="button" disabled title={callHint} aria-describedby="call-hint" className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold opacity-50">
            <Phone size={13} /> {t("call")}
          </button>}
        </div>
        {callsOn && <p id="call-hint" className="mt-1.5 max-w-[16rem] text-center text-[11px] text-slate-400">{callHint}</p>}
      </div>

      <section className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("customer")}</h4>
        <label className="block text-xs font-medium text-slate-600">{t("name")}<input disabled={!canReply} value={contact.contactName} maxLength={120} onChange={(e) => setContact({ ...contact, contactName: e.target.value })} className={label} /></label>
        <label className="block text-xs font-medium text-slate-600">{t("phone")}<input disabled={!canReply} value={contact.contactPhone} maxLength={20} inputMode="tel" onChange={(e) => setContact({ ...contact, contactPhone: e.target.value })} className={label} /></label>
        <label className="block text-xs font-medium text-slate-600">{t("address")}<textarea disabled={!canReply} rows={2} value={contact.contactAddress} maxLength={1000} onChange={(e) => setContact({ ...contact, contactAddress: e.target.value })} className={label} /></label>
        {canReply && (
          <button type="button" disabled={busy} onClick={() => void patch(contact, "Customer details saved")} className="rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            {t("save")}
          </button>
        )}
      </section>

      <section className="space-y-2">
        <label className="block text-xs font-medium text-slate-600">
          {t("assignedTo")}
          <select disabled={!canReply || busy} value={conv.assignedTo?.id ?? ""} onChange={(e) => void patch({ assignedToId: e.target.value || null }, "Assignment updated")} className={label}>
            <option value="">{t("unassigned")}</option>
            {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-600">
          {t("status")}
          <select disabled={!canReply || busy} value={conv.status} onChange={(e) => void patch({ status: e.target.value })} className={label}>
            <option value="OPEN">{t("open")}</option>
            <option value="RESOLVED">{t("resolved")}</option>
          </select>
        </label>
      </section>

      <section>
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("tags")}</h4>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {conv.tags.map((tag) => (
            <span key={tag.id} className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${tagTone(tag.color)}`}>
              {tag.name}
              {canReply && <button type="button" aria-label={"Remove " + tag.name} onClick={() => void patch({ tagIds: conv.tags.filter((x) => x.id !== tag.id).map((x) => x.id) })}><X size={11} /></button>}
            </span>
          ))}
        </div>
        {canReply && (
          <div className="mt-2 flex gap-1.5">
            <input list={"tags-" + conv.id} value={newTag} maxLength={40} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addTag(); } }} placeholder={t("addTag")} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs" />
            <datalist id={"tags-" + conv.id}>{unusedTags.map((x) => <option key={x.id} value={x.name} />)}</datalist>
            <button type="button" onClick={() => void addTag()} className="rounded-lg border border-slate-200 px-2" aria-label={t("addTag")}><Plus size={14} /></button>
          </div>
        )}
      </section>

      <CustomerExtras conversationId={conv.id} accountId={conv.accountId} canReply={canReply} contact={{ customerName: conv.contactName, phone: conv.contactPhone, address: conv.contactAddress }} assignees={assignees} />

      <section>
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("notes")}</h4>
        <p className="mt-1 text-xs text-slate-500">{t("notesHint")}</p>
        {canReply && (
          <>
            <textarea value={note} rows={3} maxLength={4000} onChange={(e) => setNote(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 p-2 text-sm" />
            <button type="button" disabled={busy || !note.trim()} onClick={() => void addNote()} className="rounded-lg bg-[var(--accent-600)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{t("addNote")}</button>
          </>
        )}
        <div className="mt-3 space-y-2">
          {conv.notes.length === 0 && <p className="text-xs text-slate-500">{t("noNotes")}</p>}
          {conv.notes.map((n) => (
            <div key={n.id} className="rounded-lg bg-amber-50/60 p-2">
              <p className="whitespace-pre-wrap break-words text-slate-700">{n.text}</p>
              <p className="mt-1 text-[10px] text-slate-400">{n.author} · {new Date(n.createdAt).toLocaleString()}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
