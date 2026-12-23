"use client";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, ExternalLink, EyeOff, MessageSquare, Send } from "lucide-react";
import type { StringKey } from "@/lib/support/strings";
import ChannelIcon from "./ChannelIcon";
import { EmptyState } from "./ConversationList";
import { timeAgo } from "./types";

export type InboxComment = {
  id: string;
  accountId: string;
  pageName: string;
  message: string;
  createdTime: string | null;
  fromName: string;
  permalink: string | null;
  hidden: boolean;
  replyCount: number;
  replied: boolean;
  replies: Array<{ id: string; message: string; createdTime: string | null; fromName: string; fromPage: boolean }>;
  post: { id: string; message: string; permalink: string | null; picture: string | null; createdTime: string | null };
};

type T = (k: StringKey) => string;

const excerpt = (text: string, n: number) => (text.length > n ? text.slice(0, n - 1) + "…" : text);

/** Left column for the Comments tab. */
export function CommentList({
  t,
  comments,
  loaded,
  errors,
  unrepliedOnly,
  setUnrepliedOnly,
  selectedId,
  onSelect,
}: {
  t: T;
  comments: InboxComment[];
  loaded: boolean;
  errors: string[];
  unrepliedOnly: boolean;
  setUnrepliedOnly: (v: boolean) => void;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const shown = unrepliedOnly ? comments.filter((c) => !c.replied) : comments;
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-3 pt-3 text-xs">
        <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-600">
          <input type="checkbox" checked={unrepliedOnly} onChange={(e) => setUnrepliedOnly(e.target.checked)} className="accent-[var(--accent-600)]" />
          {t("unrepliedOnly")}
        </label>
        <span className="text-slate-400">{shown.length}</span>
      </div>
      {errors.length > 0 && <p className="mx-3 mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 break-words">{errors.join(" · ")}</p>}
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {!loaded ? (
          <p className="p-6 text-center text-sm text-slate-500">{t("commentsLoading")}</p>
        ) : shown.length === 0 ? (
          <EmptyState title={t("noComments")} hint={t("noCommentsHint")} />
        ) : (
          shown.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              className={`flex w-full gap-3 border-b border-slate-50 px-3 py-3 text-left hover:bg-slate-50 ${selectedId === c.id ? "bg-[var(--accent-50)]" : ""}`}
            >
              <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-600">
                {c.fromName.charAt(0).toUpperCase()}
                <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-0.5">
                  <ChannelIcon channel="FACEBOOK" size={13} />
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-slate-900">{c.fromName}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-slate-400">{timeAgo(c.createdTime)}</span>
                </span>
                <span className="block truncate text-xs text-slate-600">{c.message || "…"}</span>
                <span className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span className="truncate">
                    {t("onPost")}: {excerpt(c.post.message || t("noPostText"), 40)}
                  </span>
                  {c.replied && (
                    <span className="flex shrink-0 items-center gap-0.5 text-green-700">
                      <CheckCircle2 size={11} /> {t("pageReplied")}
                    </span>
                  )}
                  {c.hidden && <span className="shrink-0 rounded bg-slate-100 px-1 text-slate-600">{t("commentHidden")}</span>}
                </span>
              </span>
            </button>
          ))
        )}
      </div>
    </>
  );
}

/** Centre panel: one comment, its replies, and the public reply box. */
export function CommentDetail({ t, comment, canReply, onBack, onChanged }: { t: T; comment: InboxComment | null; canReply: boolean; onBack: () => void; onChanged: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Array<{ id: string; message: string }>>([]);
  const [hidden, setHidden] = useState(comment?.hidden ?? false);

  if (!comment) return <EmptyState title={t("noChatSelected")} hint={t("pickComment")} />;

  async function reply(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy || !comment) return;
    setBusy(true);
    const res = await fetch("/api/facebook/comments/reply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: comment.accountId, commentId: comment.id, message }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error || "Reply failed");
    setSent((s) => [...s, { id: json.replyId ?? String(Date.now()), message }]);
    setText("");
    toast.success("Reply published");
    onChanged();
  }

  async function toggleHidden() {
    if (busy || !comment) return;
    setBusy(true);
    const res = await fetch("/api/facebook/comments/moderate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: comment.accountId, commentId: comment.id, hide: !hidden }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast.error(json.error || "Request failed");
    setHidden(!hidden);
    onChanged();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
        <button type="button" onClick={onBack} className="lg:hidden" aria-label={t("back")}>
          <ArrowLeft size={18} />
        </button>
        <ChannelIcon channel="FACEBOOK" size={20} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{comment.fromName}</p>
          <p className="truncate text-xs text-slate-500">{comment.pageName}</p>
        </div>
        {canReply && (
          <button type="button" disabled={busy} onClick={() => void toggleHidden()} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50">
            <EyeOff size={13} /> {hidden ? t("commentUnhide") : t("commentHide")}
          </button>
        )}
        {comment.permalink && (
          <a href={comment.permalink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-semibold text-[var(--accent-600)]">
            <ExternalLink size={13} /> <span className="hidden sm:inline">{t("viewOnFacebook")}</span>
          </a>
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 xl:hidden">
          <span className="font-semibold">{t("onPost")}:</span> {excerpt(comment.post.message || t("noPostText"), 160)}
        </div>
        <div className={`max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-sm shadow-sm ${hidden ? "opacity-60" : ""}`}>
          <p className="whitespace-pre-wrap break-words">{comment.message || "…"}</p>
          <p className="mt-1 text-[11px] text-slate-400">
            {timeAgo(comment.createdTime)}
            {hidden ? " · " + t("commentHidden") : ""}
          </p>
        </div>
        {comment.replies.map((r) => (
          <div key={r.id} className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${r.fromPage ? "ml-auto rounded-tr-sm bg-[var(--accent-600)] text-white" : "ml-6 rounded-tl-sm bg-white"}`}>
            {!r.fromPage && <p className="text-[11px] font-semibold text-slate-500">{r.fromName}</p>}
            <p className="whitespace-pre-wrap break-words">{r.message}</p>
            <p className={`mt-1 text-[11px] ${r.fromPage ? "text-white/70" : "text-slate-400"}`}>{timeAgo(r.createdTime)}</p>
          </div>
        ))}
        {sent.map((r) => (
          <div key={r.id} className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-[var(--accent-600)] px-3.5 py-2.5 text-sm text-white shadow-sm">
            <p className="whitespace-pre-wrap break-words">{r.message}</p>
          </div>
        ))}
        {comment.replyCount > comment.replies.length + sent.length && (
          <p className="text-center text-xs text-slate-400">
            {comment.replyCount - comment.replies.length} {t("replies")} · {t("viewOnFacebook")}
          </p>
        )}
      </div>
      {canReply ? (
        <form onSubmit={reply} className="border-t border-slate-100 p-3">
          <div className="flex items-end gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={8000} rows={2} placeholder={t("commentReplyPlaceholder")} className="min-h-[44px] flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <button type="submit" disabled={!text.trim() || busy} className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-600)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              <Send size={15} /> {t("commentSend")}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400">{t("commentPermissionNote")}</p>
        </form>
      ) : (
        <p className="border-t border-slate-100 p-3 text-xs text-slate-500">{t("commentsReadOnly")}</p>
      )}
    </div>
  );
}

/** Right panel: the post the comment belongs to. */
export function CommentPostPanel({ t, comment }: { t: T; comment: InboxComment | null }) {
  if (!comment) return <EmptyState title={t("tabComments")} hint={t("pickComment")} />;
  const { post } = comment;
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto p-4 text-sm">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        <MessageSquare size={14} /> {t("onPost")}
      </p>
      {post.picture && (
        // eslint-disable-next-line @next/next/no-img-element -- Meta CDN image, shown as-is
        <img src={post.picture} alt="" className="mt-3 max-h-64 w-full rounded-xl object-cover" referrerPolicy="no-referrer" />
      )}
      <p className="mt-3 whitespace-pre-wrap break-words text-slate-700">{post.message || t("noPostText")}</p>
      <p className="mt-2 text-xs text-slate-400">
        {comment.pageName} · {timeAgo(post.createdTime)}
      </p>
      {post.permalink && (
        <a href={post.permalink} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-600)]">
          <ExternalLink size={13} /> {t("viewOnFacebook")}
        </a>
      )}
    </div>
  );
}
