import {
  BarChart3,
  Building,
  Building2,
  Bot,
  Camera,
  CalendarDays,
  Cpu,
  FileText,
  Home,
  Inbox,
  LayoutGrid,
  ToggleRight,
  Link2,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Package,
  Palette,
  PanelsTopLeft,
  PenSquare,
  PlaySquare,
  ScrollText,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import { moduleOfPermission, type ModuleKey } from "@/lib/modules/registry";

// Single source for the sidebar, the Settings tabs and the header search.
export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Permission key needed to see the entry. */
  permission: string;
  /** Only system administrators see the entry, whatever their role grants. */
  systemAdminOnly?: boolean;
  /** Module the entry belongs to; taken from the permission when left out. */
  module?: ModuleKey;
  /** Show the entry only while this module is off. */
  insteadOf?: ModuleKey;
  /** Other addresses that belong to this entry. */
  also?: string[];
};
export type NavGroup = { title?: string; items: NavItem[] };

export const navGroups: NavGroup[] = [
  {
    items: [
      { label: "Home", href: "/", icon: Home, permission: "dashboard.view" },
      { label: "Inbox", href: "/support/inbox", icon: Inbox, permission: "support.inbox.view", also: ["/facebook/messages", "/whatsapp/inbox"] },
      // Without the Unified Inbox module each channel keeps its own simple inbox.
      { label: "WhatsApp chats", href: "/whatsapp/inbox", icon: Inbox, permission: "whatsapp.messages.view", insteadOf: "inbox" },
      { label: "Messenger chats", href: "/facebook/messages", icon: Inbox, permission: "facebook.messages.view", insteadOf: "inbox" },
      { label: "Comments", href: "/facebook/comments", icon: MessagesSquare, permission: "facebook.comments.view", also: ["/youtube/comments"] },
    ],
  },
  {
    title: "Support",
    items: [
      { label: "Overview", href: "/support", icon: LayoutGrid, permission: "support.inbox.view" },
      { label: "Catalog", href: "/support/catalog", icon: Package, permission: "support.ai.configure", module: "orders" },
      { label: "AI Setup", href: "/support/ai-setup", icon: Bot, permission: "support.ai.configure", module: "ai_care" },
      { label: "Leads & orders", href: "/support/leads", icon: ShoppingBag, permission: "support.leads.manage" },
      { label: "Chat summaries", href: "/support/summaries", icon: Sparkles, permission: "support.inbox.view", module: "ai_care" },
      { label: "Support settings", href: "/support/settings", icon: SlidersHorizontal, permission: "support.ai.configure" },
    ],
  },
  {
    title: "Publish",
    items: [
      { label: "Create post", href: "/post-video", icon: PenSquare, permission: "facebook.posts.create", also: ["/facebook/create-post", "/facebook/upload-video"] },
      { label: "Planner", href: "/content-planner", icon: CalendarDays, permission: "facebook.posts.view" },
      { label: "Posts", href: "/facebook/posts", icon: FileText, permission: "facebook.posts.view" },
      { label: "Analytics", href: "/analytics", icon: BarChart3, permission: "analytics.view" },
      { label: "Ads", href: "/ads-manager", icon: Megaphone, permission: "ads.view", also: ["/ads"] },
    ],
  },
  {
    title: "Channels",
    items: [
      { label: "Facebook Pages", href: "/facebook", icon: PanelsTopLeft, permission: "facebook.pages.view" },
      { label: "Instagram", href: "/instagram", icon: Camera, permission: "social_accounts.view", module: "instagram" },
      { label: "WhatsApp numbers", href: "/whatsapp", icon: MessageCircle, permission: "whatsapp.messages.view" },
      { label: "YouTube", href: "/youtube", icon: PlaySquare, permission: "social_accounts.view", module: "youtube" },
    ],
  },
];

/** Admin pages share one sidebar entry ("Settings") and are switched with tabs. */
export const settingsItems: NavItem[] = [
  { label: "General", href: "/settings", icon: Building2, permission: "settings.view" },
  { label: "Connected accounts", href: "/connected-accounts", icon: Link2, permission: "social_accounts.view" },
  { label: "Team", href: "/team", icon: Users, permission: "users.manage", systemAdminOnly: true },
  { label: "Roles", href: "/roles-permissions", icon: ShieldCheck, permission: "roles.manage", systemAdminOnly: true, also: ["/roles"] },
  { label: "Activity log", href: "/activity-logs", icon: ScrollText, permission: "activity_logs.view" },
  { label: "Companies", href: "/settings/companies", icon: Building, permission: "settings.view", systemAdminOnly: true },
  { label: "Modules", href: "/settings/modules", icon: ToggleRight, permission: "settings.view", systemAdminOnly: true },
  { label: "Appearance", href: "/settings/appearance", icon: Palette, permission: "settings.view", systemAdminOnly: true },
  { label: "AI providers", href: "/settings/ai-providers", icon: Cpu, permission: "settings.view", systemAdminOnly: true },
];

/** Reachable from search only; the pages above link to them. */
const searchOnlyItems: NavItem[] = [
  { label: "Create Facebook post", href: "/facebook/create-post", icon: PenSquare, permission: "facebook.posts.create" },
  { label: "Upload Facebook video", href: "/facebook/upload-video", icon: PlaySquare, permission: "facebook.posts.publish" },
  { label: "WhatsApp templates", href: "/whatsapp/templates", icon: MessageCircle, permission: "whatsapp.messages.view" },
];

const primaryItems = navGroups.flatMap((g) => g.items);
export const searchItems: NavItem[] = [...primaryItems, ...searchOnlyItems, ...settingsItems];

export function canSee(item: NavItem, permissions: string[], systemAdmin: boolean, offModules: ModuleKey[]) {
  const moduleKey = item.module ?? moduleOfPermission(item.permission);
  if (moduleKey && offModules.includes(moduleKey)) return false;
  if (item.insteadOf && !offModules.includes(item.insteadOf)) return false;
  return systemAdmin || (!item.systemAdminOnly && permissions.includes(item.permission));
}

/** The entry whose address is the longest match for `pathname`, so /facebook/posts never also lights up /facebook. */
export function activeHref(pathname: string, items: NavItem[] = [...primaryItems, ...settingsItems]): string | null {
  let best: { href: string; length: number } | null = null;
  for (const item of items) {
    for (const path of [item.href, ...(item.also ?? [])]) {
      const matches = pathname === path || (path !== "/" && pathname.startsWith(path + "/"));
      if (matches && (!best || path.length > best.length)) best = { href: item.href, length: path.length };
    }
  }
  return best?.href ?? null;
}

export function isSettingsPath(pathname: string) {
  const href = activeHref(pathname);
  return settingsItems.some((item) => item.href === href);
}
