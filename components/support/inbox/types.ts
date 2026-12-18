export type Channel = "FACEBOOK" | "INSTAGRAM" | "WHATSAPP" | "WEBSITE" | "CALL";

export type Tag = { id: string; name: string; color: string };

export type Conversation = {
  id: string;
  channel: Channel;
  accountId: string;
  accountName: string;
  contactName: string | null;
  contactPhone: string | null;
  contactAvatarUrl: string | null;
  externalThreadId: string;
  status: "OPEN" | "RESOLVED";
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastMessageDirection: "IN" | "OUT" | "ECHO" | null;
  lastInboundAt: string | null;
  windowExpiresAt: string | null;
  aiEnabled: boolean;
  aiPausedReason: string | null;
  assignedTo: { id: string; name: string } | null;
  tags: Tag[];
};

export type ConversationDetail = Conversation & {
  contactAddress: string | null;
  contactProfileUrl: string | null;
  aiPausedAt: string | null;
  aiReplyCount: number;
  createdAt: string;
  notes: Array<{ id: string; text: string; author: string; createdAt: string }>;
};

export type Message = {
  id: string;
  direction: "IN" | "OUT" | "ECHO";
  senderType: "CUSTOMER" | "AI" | "STAFF" | "PHONE" | "SYSTEM";
  senderName: string | null;
  type: string;
  body: string | null;
  attachments: Array<{ index: number; kind: string; mime: string | null; name: string | null }>;
  replyToExternalId: string | null;
  externalId: string | null;
  status: string | null;
  error: string | null;
  ai: { provider: string | null; model: string | null } | null;
  timestamp: string;
};

export type InboxAccount = { value: string; accountId: string; channel: Channel; name: string; detail: string };

export function displayName(c: { contactName: string | null; contactPhone: string | null; externalThreadId: string; channel: Channel }) {
  return c.contactName || c.contactPhone || (c.channel === "WHATSAPP" ? "+" + c.externalThreadId : "Customer " + c.externalThreadId.slice(-4));
}

export function timeAgo(iso: string | null) {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "now";
  if (m < 60) return m + "m";
  const h = Math.round(m / 60);
  if (h < 24) return h + "h";
  const d = Math.round(h / 24);
  return d < 7 ? d + "d" : new Date(iso).toLocaleDateString();
}
