"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

export default function RemoveNumberButton({ accountId, name, phone, chats }: { accountId: string; name: string; phone: string | null; chats: number }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const remove = async () => {
    const label = phone ? `${name} (${phone})` : name;
    const kept = chats === 1 ? "Its 1 chat stays" : `Its ${chats} chats stay`;
    if (
      !window.confirm(
        `Remove ${label} from the hub?\n\n` +
          "The hub will stop receiving and sending messages for this number, including AI replies. " +
          (chats ? `${kept} in the inbox, but nobody can reply from here. ` : "") +
          "The number itself is not deleted from WhatsApp or Meta, and you can add it again later.",
      )
    )
      return;
    setBusy(true);
    try {
      const res = await fetch("/api/whatsapp/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: accountId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not remove this number.");
      toast.success("WhatsApp number removed");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove this number.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void remove()}
      aria-label={"Remove " + name}
      className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
    >
      <Trash2 size={14} aria-hidden="true" />
      {busy ? "Removing..." : "Remove"}
    </button>
  );
}
