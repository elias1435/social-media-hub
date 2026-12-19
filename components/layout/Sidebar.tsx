"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useState } from "react";
import WhatsAppUnreadBadge from "@/components/whatsapp/WhatsAppUnreadBadge";
import SupportUnreadBadge from "@/components/support/SupportUnreadBadge";
import {
  LayoutDashboard,
  PanelsTopLeft,
  PlaySquare,
  MessageCircle,
  Camera,
  Megaphone,
  CalendarDays,
  MessagesSquare,
  Inbox,
  BarChart3,
  Users,
  ShieldCheck,
  Link2,
  Settings,
  Headphones,
  ScrollText,
  Menu, X,
  LayoutGrid,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  Package,
  Cpu,
} from "lucide-react";

export const menuItems = [
  { label: "Dashboard", icon: LayoutDashboard, href: "/" },
  { label: "Facebook Pages", icon: PanelsTopLeft, href: "/facebook" },
  { label: "Instagram Accounts", icon: Camera, href: "/instagram" },
  { label: "YouTube Channels", icon: PlaySquare, href: "/youtube" },
  { label: "WhatsApp Numbers", icon: MessageCircle, href: "/whatsapp" },
  { label: "Ads Manager", icon: Megaphone, href: "/ads-manager" },
  { label: "Post / Video", icon: CalendarDays, href: "/post-video" },
  { label: "Content Planner", icon: CalendarDays, href: "/content-planner" },
  { label: "Comments", icon: MessagesSquare, href: "/facebook/comments" },
  { label: "Messages / Inbox", icon: Inbox, href: "/facebook/messages" },
  { label: "Analytics / Reports", icon: BarChart3, href: "/analytics" },
];

// Support Suite group (spec §11). Later phases add Leads, Catalog, AI Setup, Calls, Insights.
export const supportItems = [
  { label: "Support Inbox", icon: Inbox, href: "/support/inbox" },
  { label: "Support Overview", icon: LayoutGrid, href: "/support" },
  { label: "Catalog", icon: Package, href: "/support/catalog" },
  { label: "Support Settings", icon: SlidersHorizontal, href: "/support/settings" },
];

const bottomItems = [
  { label: "Team / Users", icon: Users, href: "/team" },
  { label: "Roles & Permissions", icon: ShieldCheck, href: "/roles-permissions" },
  { label: "Activity Logs", icon: ScrollText, href: "/activity-logs" },
  { label: "Connected Accounts", icon: Link2, href: "/connected-accounts" },
  { label: "Settings", icon: Settings, href: "/settings" },
  { label: "Appearance", icon: Palette, href: "/settings/appearance" },
  { label: "AI Providers", icon: Cpu, href: "/settings/ai-providers" },
];

export const permissionByRoute:Record<string,string> = {"/":"dashboard.view","/facebook":"facebook.pages.view","/instagram":"social_accounts.view","/youtube":"social_accounts.view","/whatsapp":"whatsapp.messages.view","/ads-manager":"ads.view","/post-video":"facebook.posts.create","/content-planner":"facebook.posts.view","/facebook/comments":"facebook.comments.view","/facebook/messages":"facebook.messages.view","/analytics":"analytics.view","/team":"users.manage","/roles-permissions":"roles.manage","/activity-logs":"activity_logs.view","/connected-accounts":"social_accounts.view","/settings":"settings.view","/support":"support.inbox.view","/support/inbox":"support.inbox.view","/support/settings":"support.ai.configure","/support/catalog":"support.ai.configure"};

function isActive(pathname: string, href: string) {
  if (href === "/" || href === "/support" || href === "/settings") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function Sidebar({permissions,systemAdmin,collapsed=false,onToggleCollapsed}:{permissions:string[];systemAdmin:boolean;collapsed?:boolean;onToggleCollapsed?:()=>void}) {
  const pathname = usePathname();
  const [mobileOpen,setMobileOpen]=useState(false);
  const allowed=(href:string)=>href==="/settings/appearance"||href==="/settings/ai-providers"?systemAdmin:systemAdmin||(href!=="/team"&&href!=="/roles-permissions"&&permissions.includes(permissionByRoute[href]||"__unavailable__"));
  // Collapsed (icons only) applies from the lg breakpoint; the mobile drawer is always expanded.
  const hide=collapsed?"lg:hidden":"";
  const linkClass=(active:boolean)=>`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${collapsed?"lg:justify-center lg:px-0":""} ${active?"bg-[var(--accent-600)] text-white":"text-slate-200 hover:bg-white/10"}`;
  const visibleMenu=menuItems.filter(item=>allowed(item.href));
  const visibleBottom=bottomItems.filter(item=>allowed(item.href));
  const visibleSupport=supportItems.filter(item=>allowed(item.href));

  return (
    <>
    <button type="button" aria-label="Open navigation" onClick={()=>setMobileOpen(true)} className="fixed bottom-5 left-5 z-50 rounded-full bg-[#102b47] p-3 text-white shadow-lg lg:hidden"><Menu size={23}/></button>
    {mobileOpen&&<button type="button" aria-label="Close menu overlay" onClick={()=>setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/50 lg:hidden"/>}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col bg-[#102b47] ${collapsed?"lg:w-[72px]":""} text-white transition-transform lg:translate-x-0 ${mobileOpen?"translate-x-0":"-translate-x-full"}`}>
      <div className={`border-b border-white/10 px-5 py-5 ${collapsed?"lg:px-3":""}`}>
        <button type="button" onClick={()=>setMobileOpen(false)} aria-label="Close navigation" className="float-right lg:hidden"><X size={20}/></button>
        <Link href="/" className="flex items-center gap-3">
          <Image src="/ashik-international-logo.webp" alt="Ashik International logo" width={48} height={48} className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain" priority />
          <div className={hide}>
            <h1 className="text-[15px] font-semibold leading-tight">Ashik International</h1>
            <p className="mt-0.5 text-xs text-slate-300">Social Media Hub</p>
          </div>
        </Link>
        <p className={`mt-4 text-xs text-slate-300 ${hide}`}>Manage • Engage • Grow</p>
        {onToggleCollapsed&&<button type="button" onClick={onToggleCollapsed} aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} title={collapsed?"Expand sidebar":"Collapse sidebar"} className={`mt-3 hidden items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-white/10 lg:flex ${collapsed?"lg:mx-auto":""}`}>{collapsed?<PanelLeftOpen size={18}/>:<><PanelLeftClose size={16}/>Collapse</>}</button>}
      </div>

      <nav className={`flex-1 overflow-y-auto px-3 py-4 ${collapsed?"lg:px-2":""}`}>
        <div className="space-y-1">
          {visibleMenu.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={()=>setMobileOpen(false)}
                title={collapsed?item.label:undefined}
                className={linkClass(active)}
              >
                <Icon size={18} className="shrink-0" />
                <span className={`flex-1 ${hide}`}>{item.label}</span>
{item.href==="/whatsapp"&&<span className={hide}><WhatsAppUnreadBadge/></span>}
              </Link>
            );
          })}
        </div>

        {visibleSupport.length>0&&<>
        <div className="my-4 border-t border-white/10" />
        <p className={`mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${hide}`}>Support</p>
        <div className="space-y-1">
          {visibleSupport.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <Link key={item.href} href={item.href} onClick={()=>setMobileOpen(false)} title={collapsed?item.label:undefined} className={linkClass(active)}>
                <Icon size={18} className="shrink-0" />
                <span className={`flex-1 ${hide}`}>{item.label}</span>
                {item.href==="/support/inbox"&&<span className={hide}><SupportUnreadBadge/></span>}
              </Link>
            );
          })}
        </div>
        </>}

        <div className="my-4 border-t border-white/10" />

        <div className="space-y-1">
          {visibleBottom.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed?item.label:undefined}
                className={linkClass(active)}
              >
                <Icon size={18} className="shrink-0" />
                <span className={hide}>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <div className={`p-4 ${hide}`}>
        <div className="rounded-xl bg-white/5 p-4">
          <div className="flex gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10"><Headphones size={18} /></div>
            <div>
              <p className="text-sm font-medium">Help & Support</p>
              <p className="mt-1 text-xs leading-4 text-slate-300">Need help?<br />Contact our support team.</p>
            </div>
          </div>
        </div>
      </div>
    </aside>
    </>
  );
}
