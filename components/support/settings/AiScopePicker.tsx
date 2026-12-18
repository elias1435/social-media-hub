"use client";
import { AI_TEXT } from "@/lib/support/ai-strings";

export type ScopeAccount = { id: string; name: string; channel: string };

export default function AiScopePicker({ value, onChange, accounts }: { value: string; onChange: (v: string) => void; accounts: ScopeAccount[] }) {
  return (
    <label className="block max-w-md">
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full rounded-lg border border-slate-200 p-2 text-sm">
        <option value="org">{AI_TEXT.scopeOrg}</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.channel === "WHATSAPP" ? "WhatsApp" : "Facebook/Instagram"}: {a.name}
          </option>
        ))}
      </select>
      <span className="mt-1 block text-xs text-slate-500">{AI_TEXT.scopeHint}</span>
    </label>
  );
}
