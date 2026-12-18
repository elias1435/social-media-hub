// Accent presets for the admin Appearance page (spec D5). Shared by server and client.
export const ACCENTS = {
  blue: { label: "Blue (default)", c600: "#2563eb", c700: "#1d4ed8", c50: "#eff6ff", c100: "#dbeafe" },
  orange: { label: "Orange", c600: "#ea580c", c700: "#c2410c", c50: "#fff7ed", c100: "#ffedd5" },
  green: { label: "Green", c600: "#16a34a", c700: "#15803d", c50: "#f0fdf4", c100: "#dcfce7" },
  teal: { label: "Teal", c600: "#0d9488", c700: "#0f766e", c50: "#f0fdfa", c100: "#ccfbf1" },
  purple: { label: "Purple", c600: "#7c3aed", c700: "#6d28d9", c50: "#f5f3ff", c100: "#ede9fe" },
  rose: { label: "Rose", c600: "#e11d48", c700: "#be123c", c50: "#fff1f2", c100: "#ffe4e6" },
} as const;

export type AccentKey = keyof typeof ACCENTS;
export type Locale = "en" | "bn";

export type Appearance = {
  accent: AccentKey;
  sidebarDefault: "expanded" | "collapsed";
  defaultLocale: Locale;
};

export const DEFAULT_APPEARANCE: Appearance = { accent: "blue", sidebarDefault: "expanded", defaultLocale: "en" };

export function normalizeAppearance(raw: unknown): Appearance {
  const v = (raw && typeof raw === "object" ? raw : {}) as Partial<Appearance>;
  return {
    accent: v.accent && v.accent in ACCENTS ? v.accent : DEFAULT_APPEARANCE.accent,
    sidebarDefault: v.sidebarDefault === "collapsed" ? "collapsed" : "expanded",
    defaultLocale: v.defaultLocale === "bn" ? "bn" : "en",
  };
}

/** CSS custom properties applied on the app shell; components use var(--accent-600) etc. */
export function accentVars(accent: AccentKey): Record<string, string> {
  const a = ACCENTS[accent];
  return { "--accent-600": a.c600, "--accent-700": a.c700, "--accent-50": a.c50, "--accent-100": a.c100 };
}

export const SIDEBAR_COOKIE = "hub-sidebar";
export const LOCALE_COOKIE = "hub-locale";
