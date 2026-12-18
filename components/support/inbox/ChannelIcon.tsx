import { Globe, Phone, MessageCircle } from "lucide-react";
import type { Channel } from "./types";

// Simple in-house channel marks (no third-party brand assets).
export default function ChannelIcon({ channel, size = 16 }: { channel: Channel | "ALL"; size?: number }) {
  const s = { width: size, height: size };
  if (channel === "FACEBOOK")
    return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#1877f2" />
        <path d="M13.2 19v-6h2l.3-2.3h-2.3V9.3c0-.7.2-1.1 1.2-1.1h1.2V6.1a16 16 0 0 0-1.8-.1c-1.8 0-3 1.1-3 3.1v1.6H8.8V13h2v6z" fill="#fff" />
      </svg>
    );
  if (channel === "INSTAGRAM")
    return (
      <svg viewBox="0 0 24 24" style={s} aria-hidden="true">
        <defs>
          <linearGradient id="ig-grad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#f59e0b" />
            <stop offset=".5" stopColor="#e11d48" />
            <stop offset="1" stopColor="#7c3aed" />
          </linearGradient>
        </defs>
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="none" stroke="url(#ig-grad)" strokeWidth="2.2" />
        <circle cx="12" cy="12" r="4.2" fill="none" stroke="url(#ig-grad)" strokeWidth="2.2" />
        <circle cx="17.3" cy="6.7" r="1.2" fill="#e11d48" />
      </svg>
    );
  if (channel === "WHATSAPP")
    return (
      <span className="inline-flex items-center justify-center rounded-full bg-green-500 text-white" style={s} aria-hidden="true">
        <Phone size={Math.round(size * 0.55)} strokeWidth={2.6} />
      </span>
    );
  if (channel === "WEBSITE") return <Globe size={size} className="text-sky-600" aria-hidden="true" />;
  if (channel === "CALL") return <Phone size={size} className="text-emerald-600" aria-hidden="true" />;
  return <MessageCircle size={size} aria-hidden="true" />;
}

export const channelLabel: Record<Channel, string> = {
  FACEBOOK: "Facebook",
  INSTAGRAM: "Instagram",
  WHATSAPP: "WhatsApp",
  WEBSITE: "Website",
  CALL: "Calls",
};
