// The sellable modules of the hub, and what each one needs to work (docs/modules.md).
// Pure data and functions: safe to import from client and server code.

export const MODULE_KEYS = ["facebook", "instagram", "whatsapp", "youtube", "inbox", "orders", "ai_care", "marketing", "calls", "ads", "analytics"] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export type ModuleDef = {
  name: string;
  description: string;
  /** Modules that must be on for this one to work. */
  requires: ModuleKey[];
  /** State of a company that has no saved choice. New modules must start as false, so nobody gets them for free. */
  defaultOn: boolean;
  /** false = not finished yet: always off and cannot be switched on. */
  available: boolean;
  /** What the person should know before switching it off. */
  offNote?: string;
  /** What the person should know before switching it on. */
  onNote?: string;
};

export const MODULES: Record<ModuleKey, ModuleDef> = {
  facebook: {
    name: "Facebook Pages",
    description: "Connect Pages, publish and schedule posts, videos and Reels, answer comments.",
    requires: [],
    defaultOn: true,
    available: true,
    offNote: "Posts already scheduled on Facebook will still be published by Facebook.",
  },
  instagram: {
    name: "Instagram",
    description: "Publish and schedule photos, and receive Instagram messages in the inbox. Instagram connects through a Facebook Page.",
    requires: ["facebook"],
    defaultOn: true,
    available: true,
    offNote: "Scheduled Instagram photos will not be published.",
  },
  whatsapp: {
    name: "WhatsApp",
    description: "Connect WhatsApp numbers, chat with customers and manage message templates.",
    requires: [],
    defaultOn: true,
    available: true,
  },
  youtube: {
    name: "YouTube",
    description: "Manage channels, upload videos and answer comments.",
    requires: [],
    defaultOn: false,
    available: false,
  },
  inbox: {
    name: "Unified Inbox",
    description: "All customer chats in one place, with notes, tags and team assignment.",
    requires: [],
    defaultOn: true,
    available: true,
  },
  orders: {
    name: "Leads, Orders & Tickets",
    description: "Product catalog, customer orders, leads and support tickets.",
    requires: ["inbox"],
    defaultOn: true,
    available: true,
  },
  ai_care: {
    name: "AI Customer Care",
    description: "The AI answers customers, takes orders, creates tickets and writes chat summaries.",
    requires: ["inbox", "orders"],
    defaultOn: true,
    available: true,
    offNote: "The AI stops answering customers at once. Your team has to reply.",
    onNote: "If AI replies are set to on in AI Setup, the AI starts answering customers again at once.",
  },
  marketing: {
    name: "Automated Marketing",
    description: "Automatic follow-ups in chats and keyword replies to Facebook comments.",
    requires: ["ai_care"],
    defaultOn: true,
    available: true,
    onNote: "Follow-ups and comment replies that are set to on start working again.",
  },
  calls: {
    name: "Phone Calls",
    description: "Phone line settings. Calling from the browser comes later.",
    requires: ["inbox"],
    defaultOn: true,
    available: true,
  },
  ads: {
    name: "Facebook Ads",
    description: "Ad reports and campaign controls for system administrators.",
    requires: [],
    defaultOn: true,
    available: true,
  },
  analytics: {
    name: "Analytics",
    description: "Page followers, publishing and reply reports.",
    requires: ["facebook"],
    defaultOn: true,
    available: true,
  },
};

export function isModuleKey(v: unknown): v is ModuleKey {
  return typeof v === "string" && (MODULE_KEYS as readonly string[]).includes(v);
}

/** Everything `key` needs, directly or through another module. */
export function requirementsOf(key: ModuleKey): ModuleKey[] {
  const found = new Set<ModuleKey>();
  const visit = (k: ModuleKey) => {
    for (const r of MODULES[k].requires) {
      if (found.has(r)) continue;
      found.add(r);
      visit(r);
    }
  };
  visit(key);
  return MODULE_KEYS.filter((k) => found.has(k));
}

/** Everything that stops working without `key`. */
export function dependentsOf(key: ModuleKey): ModuleKey[] {
  return MODULE_KEYS.filter((k) => requirementsOf(k).includes(key));
}

/** The modules that are on, from saved choices. A module whose requirement is off counts as off. */
export function resolveModules(saved: Partial<Record<string, boolean>>): ModuleKey[] {
  const on = (k: ModuleKey) => MODULES[k].available && (saved[k] ?? MODULES[k].defaultOn);
  return MODULE_KEYS.filter((k) => on(k) && requirementsOf(k).every(on));
}

/** What changes when `key` is switched: requirements are switched on with it, dependents are switched off with it. */
export function changesFor(current: ModuleKey[], key: ModuleKey, enabled: boolean): ModuleKey[] {
  return enabled
    ? [key, ...requirementsOf(key)].filter((k) => !current.includes(k))
    : [key, ...dependentsOf(key)].filter((k) => current.includes(k));
}

/** The module a role permission belongs to; null for permissions every company has (team, settings, activity). */
export function moduleOfPermission(permission: string): ModuleKey | null {
  if (permission.startsWith("facebook.")) return "facebook";
  if (permission.startsWith("whatsapp.")) return "whatsapp";
  if (permission.startsWith("ads.")) return "ads";
  if (permission.startsWith("analytics.")) return "analytics";
  if (permission === "support.leads.manage") return "orders";
  if (permission === "support.calls.use") return "calls";
  if (permission.startsWith("support.")) return "inbox";
  return null;
}
