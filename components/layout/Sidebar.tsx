"use client";

import Link from "next/link";
import Image from "next/image";
import { useOffModules } from "@/components/layout/ModulesContext";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Settings, X, type LucideIcon } from "lucide-react";
import SupportUnreadBadge from "@/components/support/SupportUnreadBadge";
import { activeHref, canSee, isSettingsPath, navGroups, settingsItems } from "@/components/layout/navigation";

type Props = {
  companyName: string;
  permissions: string[];
  systemAdmin: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
};

export default function Sidebar({ companyName, permissions, systemAdmin, collapsed, onToggleCollapsed, mobileOpen, onCloseMobile }: Props) {
  const pathname = usePathname();
  const offModules = useOffModules();
  const current = activeHref(pathname);
  const groups = navGroups
    .map((group) => ({ ...group, items: group.items.filter((item) => canSee(item, permissions, systemAdmin, offModules)) }))
    .filter((group) => group.items.length > 0);
  const firstSettings = settingsItems.find((item) => canSee(item, permissions, systemAdmin, offModules));
  // Collapsed (icons only) applies from the lg breakpoint; the mobile drawer is always expanded.
  const hide = collapsed ? "lg:hidden" : "";
  const rowClass = `flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium ${collapsed ? "lg:justify-center lg:px-0 lg:py-2.5" : ""}`;

  function navLink(href: string, label: string, Icon: LucideIcon, active: boolean) {
    return (
      <Link
        key={href}
        href={href}
        onClick={onCloseMobile}
        title={collapsed ? label : undefined}
        aria-label={collapsed ? label : undefined}
        aria-current={active ? "page" : undefined}
        className={`relative ${rowClass} ${active ? "bg-[var(--accent-50)] text-[var(--accent-700)]" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
      >
        <Icon size={19} strokeWidth={1.9} className="shrink-0" />
        <span className={`min-w-0 flex-1 truncate ${hide}`}>{label}</span>
        {href === "/support/inbox" && (
          <span className={collapsed ? "lg:absolute lg:right-0.5 lg:top-0" : ""}>
            <SupportUnreadBadge />
          </span>
        )}
      </Link>
    );
  }

  return (
    <>
      {mobileOpen && <button type="button" aria-label="Close menu overlay" onClick={onCloseMobile} className="fixed inset-0 z-40 bg-black/40 lg:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-slate-200 bg-white transition-transform lg:visible lg:translate-x-0 ${collapsed ? "lg:w-[72px]" : "lg:w-[240px]"} ${mobileOpen ? "translate-x-0" : "invisible -translate-x-full"}`}>
        <div className={`flex h-16 shrink-0 items-center gap-2 px-4 ${collapsed ? "lg:justify-center lg:px-0" : ""}`}>
          <Link href="/" onClick={onCloseMobile} className="flex min-w-0 flex-1 items-center gap-2.5 lg:flex-initial">
            <Image src="/ashik-international-logo.webp" alt="Ashik International logo" width={36} height={36} className="h-9 w-9 shrink-0 rounded-lg object-contain" priority />
            <span className={`min-w-0 ${hide}`}>
              <span className="block truncate text-sm font-semibold leading-tight text-slate-900">{companyName}</span>
              <span className="block truncate text-xs text-slate-500">Social Media Hub</span>
            </span>
          </Link>
          <button type="button" onClick={onCloseMobile} aria-label="Close navigation" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden">
            <X size={20} />
          </button>
        </div>

        <nav aria-label="Main" className="demo-scrollbar flex-1 overflow-y-auto px-3 pb-4 pt-2">
          {groups.map((group, index) => (
            <div key={group.title ?? "main"} className={index > 0 ? "mt-5" : ""}>
              {group.title && <p className={`mb-1 px-3 text-xs font-medium text-slate-400 ${hide}`}>{group.title}</p>}
              {group.title && collapsed && <div className="mx-2 mb-3 hidden border-t border-slate-200 lg:block" />}
              <div className="space-y-0.5">{group.items.map((item) => navLink(item.href, item.label, item.icon, item.href === current))}</div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 space-y-0.5 border-t border-slate-200 p-3">
          {firstSettings && navLink(firstSettings.href, "Settings", Settings, isSettingsPath(pathname))}
          <button type="button" onClick={onToggleCollapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : undefined} className={`${rowClass} hidden text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:flex`}>
            {collapsed ? <PanelLeftOpen size={19} strokeWidth={1.9} /> : <PanelLeftClose size={19} strokeWidth={1.9} />}
            <span className={hide}>Collapse</span>
          </button>
        </div>
      </aside>
    </>
  );
}
