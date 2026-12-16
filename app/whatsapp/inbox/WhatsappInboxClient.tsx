"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Send } from "lucide-react";
import DemoAvatar from "@/components/ui/DemoAvatar";

type Account = { id: string; name: string; phone: string };
type Conversation = {
  contactWaId: string;
  contactName: string | null;
  lastBody: string | null;
  lastAt: string;
  lastInboundAt: string | null;
  unread: number;
};
type Message = {
  id: string;
  direction: "INBOUND" | "OUTBOUND" | "ECHO";
  body: string | null;
  type: string;
  status: string | null;
  timestamp: string;
};

const WINDOW_MS = 24 * 60 * 60 * 1000;
const POLL_MS = 3000;

function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return m + "m";
  const h = Math.round(m / 60);
  return h < 24 ? h + "h" : Math.round(h / 24) + "d";
}

export default function WhatsappInboxClient({
  accounts,
  initialAccountId,
  canReply,
}: {
  accounts: Account[];
  initialAccountId: string;
  canReply: boolean;
}) {
  const [accountId, setAccountId] = useState(initialAccountId);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [contact, setContact] = useState("");
  const [thread, setThread] = useState<Message[]>([]);
  const [query, setQuery] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const loadConversations = useCallback(async () => {
    if (!accountId) return;
    const res = await fetch("/api/whatsapp/messages?accountId=" + encodeURIComponent(accountId), { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error ?? "Could not load conversations");
      return;
    }
    setConversations(json.conversations ?? []);
  }, [accountId]);

  const loadThread = useCallback(async () => {
    if (!accountId || !contact) {
      setThread([]);
      return;
    }
    const res = await fetch(
      "/api/whatsapp/messages?accountId=" + encodeURIComponent(accountId) + "&contact=" + encodeURIComponent(contact),
      { cache: "no-store" },
    );
    const json = await res.json().catch(() => ({}));
    if (res.ok) setThread(json.messages ?? []);
  }, [accountId, contact]);

  useEffect(() => {
    void loadConversations();
    const t = setInterval(() => void loadConversations(), POLL_MS);
    return () => clearInterval(t);
  }, [loadConversations]);

  useEffect(() => {
    void loadThread();
    const t = setInterval(() => void loadThread(), POLL_MS);
    return () => clearInterval(t);
  }, [loadThread]);

  // Refresh immediately when the sidebar badge detects a new message.
  useEffect(() => {
    const onNew = () => {
      void loadConversations();
      void loadThread();
    };
    window.addEventListener("whatsapp:new-message", onNew);
    return () => window.removeEventListener("whatsapp:new-message", onNew);
  }, [loadConversations, loadThread]);

  const markRead = useCallback(
    async (who: string) => {
      if (!accountId || !who) return;
      await fetch("/api/whatsapp/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId, contact: who }),
      }).catch(() => null);
      setConversations((list) => list.map((c) => (c.contactWaId === who ? { ...c, unread: 0 } : c)));
      window.dispatchEvent(new Event("whatsapp:read"));
    },
    [accountId],
  );

  // Mark the open conversation as read whenever new messages arrive while it is on screen.
  const openUnread = conversations.find((c) => c.contactWaId === contact)?.unread ?? 0;
  useEffect(() => {
    if (contact && openUnread > 0 && document.visibilityState === "visible") void markRead(contact);
  }, [contact, openUnread, markRead]);

  const account = accounts.find((a) => a.id === accountId);
  const active = conversations.find((c) => c.contactWaId === contact);
  const windowOpen = !!active?.lastInboundAt && Date.now() - new Date(active.lastInboundAt).getTime() < WINDOW_MS;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? conversations.filter((c) => ((c.contactName ?? "") + " " + c.contactWaId).toLowerCase().includes(q)) : conversations;
  }, [conversations, query]);

  const switchAccount = (id: string) => {
    setAccountId(id);
    setContact("");
    setConversations([]);
    setError("");
  };

  const send = async () => {
    const body = text.trim();
    if (!body || !contact) return;
    if (!window.confirm("Send this reply to " + (active?.contactName ?? "+" + contact) + "?")) return;
    setSending(true);
    setError("");
    const res = await fetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId, to: contact, text: body }),
    });
    const json = await res.json().catch(() => ({}));
    setSending(false);
    if (!res.ok) {
      setError(json.error ?? "Send failed");
      return;
    }
    setText("");
    void loadThread();
    void loadConversations();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold text-slate-500">WhatsApp number</span>
          <select value={accountId} onChange={(e) => switchAccount(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}{a.phone ? " (" + a.phone + ")" : ""}
              </option>
            ))}
          </select>
        </label>
        <span className="pb-2 text-xs text-slate-500">{conversations.length} conversations</span>
      </div>

      {!canReply && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          Read-only access: your role can view conversations but cannot reply. Ask an administrator to grant whatsapp.messages.reply.
        </div>
      )}
      {error && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}

      <div className="grid min-h-[650px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:grid-cols-[320px_1fr]">
        <aside className="border-r border-slate-200">
          <div className="p-4">
            <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3">
              <Search size={16} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-transparent py-2.5 text-sm outline-none" placeholder="Search conversations..." />
            </div>
          </div>
          {filtered.length === 0 && <p className="px-4 text-sm text-slate-500">No conversations yet.</p>}
          {filtered.map((c) => (
            <button
              key={c.contactWaId}
              type="button"
              onClick={() => setContact(c.contactWaId)}
              className={"flex w-full items-center gap-3 border-t border-slate-100 px-4 py-4 text-left " + (contact === c.contactWaId ? "bg-green-50" : "")}
            >
              <DemoAvatar name={c.contactName ?? c.contactWaId} />
              <div className="min-w-0 flex-1">
                <p className={"truncate text-sm " + (c.unread > 0 ? "font-bold text-slate-900" : "font-semibold")}>{c.contactName ?? "+" + c.contactWaId}</p>
                <p className="truncate text-xs text-slate-500">{c.lastBody}</p>
              </div>
              <span className="flex flex-col items-end gap-1">
                <span className="text-xs text-slate-400">{ago(c.lastAt)}</span>
                {c.unread > 0 && (
                  <span className="min-w-[20px] rounded-full bg-green-500 px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white">
                    {c.unread}
                  </span>
                )}
              </span>
            </button>
          ))}
        </aside>

        <section className="flex flex-col">
          {!contact ? (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-slate-500">Select a conversation.</div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-slate-200 p-4">
                <DemoAvatar name={active?.contactName ?? contact} />
                <div>
                  <p className="font-semibold">{active?.contactName ?? "+" + contact}</p>
                  <p className="text-xs text-green-600">+{contact} via {account?.name}</p>
                </div>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto bg-[#efeae2] p-6">
                {thread.map((m) => (
                  <div
                    key={m.id}
                    className={
                      "max-w-[70%] rounded-2xl p-3 text-sm shadow-sm " +
                      (m.direction === "INBOUND" ? "rounded-tl-md bg-white" : "ml-auto rounded-tr-md bg-[#d9fdd3]")
                    }
                  >
                    <p className="whitespace-pre-wrap break-words">{m.body ?? "[" + m.type + "]"}</p>
                    <p className="mt-1 text-right text-[10px] text-slate-500">
                      {new Date(m.timestamp).toLocaleString()}
                      {m.direction === "ECHO" ? " - sent from phone" : ""}
                      {m.direction === "OUTBOUND" && m.status ? " - " + m.status : ""}
                    </p>
                  </div>
                ))}
              </div>
              {canReply && (
                <div className="border-t border-slate-200 p-4">
                  {!windowOpen && (
                    <p className="mb-2 text-xs text-amber-700">
                      The 24-hour reply window is closed. The customer must message first, or send an approved template.
                    </p>
                  )}
                  <div className="flex gap-3">
                    <input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void send();
                        }
                      }}
                      disabled={!windowOpen || sending}
                      className="flex-1 rounded-lg border border-slate-200 px-4 py-3 text-sm disabled:bg-slate-50"
                      placeholder="Type a reply..."
                    />
                    <button
                      type="button"
                      onClick={() => void send()}
                      disabled={!windowOpen || sending || !text.trim()}
                      className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      <Send size={16} /> {sending ? "Sending..." : "Send"}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
