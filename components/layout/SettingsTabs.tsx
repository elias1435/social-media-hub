"use client";
import Link from "next/link";
import { useOffModules } from "@/components/layout/ModulesContext";
import { usePathname } from "next/navigation";
import { activeHref, canSee, isSettingsPath, settingsItems } from "@/components/layout/navigation";

// Tabs across the admin pages; renders nothing anywhere else.
export default function SettingsTabs({ permissions, systemAdmin }: { permissions: string[]; systemAdmin: boolean }) {
  const pathname = usePathname();
  const offModules = useOffModules();
  if (!isSettingsPath(pathname)) return null;
  const items = settingsItems.filter((item) => canSee(item, permissions, systemAdmin, offModules));
  if (items.length < 2) return null;
  const current = activeHref(pathname);
  return (
    <nav aria-label="Settings sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {items.map(({ href, label, icon: Icon }) => {
        const active = href === current;
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium ${active ? "border-[var(--accent-600)] text-[var(--accent-700)]" : "border-transparent text-slate-500 hover:text-slate-900"}`}>
            <Icon size={16} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
