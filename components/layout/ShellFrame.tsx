"use client";
import { useCallback, useState, type ReactNode } from "react";
import Sidebar from "@/components/layout/Sidebar";
import { MobileNavContext } from "@/components/layout/MobileNavContext";
import { OffModulesContext } from "@/components/layout/ModulesContext";
import type { ModuleKey } from "@/lib/modules/registry";
import { SIDEBAR_COOKIE } from "@/lib/appearance-presets";
import { setPreferenceCookie } from "@/lib/client-cookie";

// Client wrapper so the sidebar can collapse to icons only (spec §11) and the content padding follows it.
export default function ShellFrame({ companyName, permissions, systemAdmin, initialCollapsed, offModules, children }: { companyName: string; permissions: string[]; systemAdmin: boolean; initialCollapsed: boolean; offModules: ModuleKey[]; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const openMobile = useCallback(() => setMobileOpen(true), []);
  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    setPreferenceCookie(SIDEBAR_COOKIE, next ? "collapsed" : "expanded");
  }
  return (
    <OffModulesContext.Provider value={offModules}>
    <MobileNavContext.Provider value={openMobile}>
      <Sidebar companyName={companyName} permissions={permissions} systemAdmin={systemAdmin} collapsed={collapsed} onToggleCollapsed={toggle} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className={`flex min-h-screen flex-col ${collapsed ? "lg:pl-[72px]" : "lg:pl-[240px]"}`}>{children}</div>
    </MobileNavContext.Provider>
    </OffModulesContext.Provider>
  );
}
