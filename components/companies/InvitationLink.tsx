"use client";
import { toast } from "sonner";

export type InvitationResult = { ok: true; url: string; emailed: boolean } | { ok: false; error: string };

/** Shown once after inviting: the link is not stored and cannot be shown again. */
export default function InvitationLink({ email, result }: { email: string; result: InvitationResult }) {
  if (!result.ok) return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">The person was not invited: {result.error}</p>;
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy. Select the link and copy it yourself.");
    }
  }
  return (
    <div role="status" className="space-y-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
      <p>{result.emailed ? `Invitation sent to ${email}.` : `The email could not be sent. Give this link to ${email} yourself.`} The link works once, for seven days, and is shown only now.</p>
      <div className="flex gap-2">
        <input readOnly value={result.url} aria-label="Invitation link" onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-lg border border-green-200 bg-white px-3 py-2 text-slate-700" />
        <button type="button" onClick={() => void copy(result.url)} className="shrink-0 rounded-lg bg-green-700 px-3 py-2 font-semibold text-white">Copy link</button>
      </div>
    </div>
  );
}
