"use client";
import { useState, type ReactNode } from "react";
import Sidebar from "@/components/layout/Sidebar";
import { SIDEBAR_COOKIE } from "@/lib/appearance-presets";
import { setPreferenceCookie } from "@/lib/client-cookie";

// Client wrapper so the sidebar can collapse to icons only (spec §11) and the content padding follows it.
export default function ShellFrame({ permissions, systemAdmin, initialCollapsed, children }: { permissions: string[]; systemAdmin: boolean; initialCollapsed: boolean; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    setPreferenceCookie(SIDEBAR_COOKIE, next ? "collapsed" : "expanded");
  }
  return (
    <>
      <Sidebar permissions={permissions} systemAdmin={systemAdmin} collapsed={collapsed} onToggleCollapsed={toggle} />
      <div className={`min-h-screen ${collapsed ? "lg:pl-[72px]" : "lg:pl-[260px]"}`}>{children}</div>
    </>
  );
}
