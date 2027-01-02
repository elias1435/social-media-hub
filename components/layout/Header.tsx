"use client";
import { useEffect, useMemo, useState } from "react";
import { useOffModules } from "@/components/layout/ModulesContext";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Search, Bell, ChevronDown, LogOut, ArrowLeft, Menu, Settings } from "lucide-react";
import { signOut } from "next-auth/react";
import { canSee, searchItems } from "@/components/layout/navigation";
import { useOpenMobileNav } from "@/components/layout/MobileNavContext";

type Page = {id:string;name:string};
type Notification = {id:string;title:string;description:string|null;href:string|null;readAt:string|null;createdAt:string};
type Props = {permissions:string[];systemAdmin:boolean;userName:string;roleName:string;pages:Page[];selectedPage:string;selectionKey:string;notifications:Notification[]};

const legalLinks=[["Privacy Policy","/privacy-policy"],["Terms of Service","/terms-of-service"],["Data Deletion","/data-deletion"]];

export default function Header({permissions,systemAdmin,userName,roleName,pages,selectedPage,selectionKey,notifications}:Props){
 const router=useRouter(); const pathname=usePathname(); const openMenu=useOpenMobileNav(); const offModules=useOffModules();
 const [search,setSearch]=useState("");
 const params=useSearchParams();
 const scopedRoutes=["/facebook/posts","/facebook/create-post","/facebook/upload-video","/facebook/comments","/facebook/messages","/content-planner","/analytics"];
 const pathId=pathname.match(/^\/facebook\/([^/]+)(?:\/(?:activity|settings|diagnostics))?$/)?.[1];
 const routePage=scopedRoutes.includes(pathname)?params.get("page"):pathId;
 const activePage=routePage==="all"&&["/analytics","/content-planner"].includes(pathname)?"all":pages.some(p=>p.id===routePage)?routePage!:selectedPage;
 useEffect(()=>{if(selectionKey&&pages.some(p=>p.id===routePage))document.cookie=selectionKey+"="+encodeURIComponent(routePage!)+"; Path=/; Max-Age=31536000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");},[routePage,selectionKey,pages]);
 function changePage(id:string){if(!selectionKey||!pages.some(p=>p.id===id))return;document.cookie=selectionKey+"="+encodeURIComponent(id)+"; Path=/; Max-Age=31536000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");const url=new URL(location.href);if(/^\/facebook\/[^/]+(?:\/(?:activity|settings|diagnostics))?$/.test(pathname)&&!["/facebook/posts","/facebook/create-post","/facebook/upload-video","/facebook/comments","/facebook/messages","/facebook/dashboard","/facebook/overview"].includes(pathname)){const suffix=pathname.split("/").slice(3).join("/");window.location.assign("/facebook/"+encodeURIComponent(id)+(suffix?"/"+suffix:""));return;}if(["/facebook/posts","/facebook/create-post","/facebook/upload-video","/facebook/comments","/facebook/messages","/content-planner","/analytics"].includes(pathname)){url.searchParams.set("page",id);window.location.assign(url.pathname+url.search);}else if(pathname==="/facebook/dashboard"){window.location.assign("/facebook/"+encodeURIComponent(id));}else window.location.reload();}
 // Analytics and the planner have their own Page filter (with "All Pages").
 const showPages=pages.length>0&&((scopedRoutes.includes(pathname)&&!["/analytics","/content-planner"].includes(pathname))||pathname==="/facebook/dashboard"||pages.some(p=>p.id===pathId));
 const nested=!searchItems.some(item=>item.href===pathname)||["/facebook/create-post","/facebook/upload-video","/whatsapp/templates"].includes(pathname);
 const [open,setOpen]=useState<"search"|"notifications"|"profile"|null>(null);
 const [inboxNotices,setInboxNotices]=useState(notifications);
 const unread=inboxNotices.filter(n=>!n.readAt).length;
 async function markRead(id:string){const res=await fetch("/api/notifications",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})});if(res.ok)setInboxNotices(old=>old.map(n=>n.id===id?{...n,readAt:new Date().toISOString()}:n));}
 const routes=useMemo(()=>searchItems.filter(item=>canSee(item,permissions,systemAdmin,offModules)),[permissions,systemAdmin,offModules]);
 const matching=useMemo(()=>routes.filter(item=>item.label.toLowerCase().includes(search.trim().toLowerCase())).slice(0,8),[routes,search]);
 useEffect(()=>{setOpen(null)},[pathname]);
 async function logout(){await signOut({redirect:false});window.location.href="/login";}
 const popClass="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-xl";
 const iconButton="rounded-xl p-2 text-slate-600 hover:bg-slate-100";
 return <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 sm:px-6">
  <button type="button" aria-label="Open navigation" onClick={openMenu} className={`${iconButton} -ml-2 lg:hidden`}><Menu size={21}/></button>
  {nested&&<button type="button" aria-label="Go back" title="Go back" onClick={()=>window.history.length>1?router.back():router.push("/")} className={`${iconButton} lg:-ml-2`}><ArrowLeft size={19}/></button>}
  {showPages&&<label className="relative order-last flex w-full min-w-0 items-center sm:order-none sm:w-auto"><span className="sr-only">Facebook Page</span><select aria-label="Active Facebook Page" className="w-full appearance-none truncate rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 text-sm font-semibold text-slate-900 outline-none focus:border-[var(--accent-600)] sm:max-w-[240px]" value={activePage} onChange={e=>changePage(e.target.value)}>{activePage==="all"&&<option value="all" disabled>All Facebook Pages</option>}{pages.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><ChevronDown size={15} className="pointer-events-none absolute right-3 text-slate-500"/></label>}
  <form onSubmit={e=>{e.preventDefault();if(matching[0]){router.push(matching[0].href);setSearch("");setOpen(null)}}} className="relative min-w-0 flex-1 sm:max-w-sm">
   <label className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 focus-within:ring-2 focus-within:ring-[var(--accent-100)]"><Search size={17} className="shrink-0 text-slate-500"/><input aria-label="Search workspace pages" value={search} onFocus={()=>setOpen("search")} onChange={e=>{setSearch(e.target.value);setOpen("search")}} placeholder="Go to…" className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-slate-500"/></label>
   {open==="search"&&search.trim()&&<div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-80 overflow-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">{matching.length?matching.map(item=>{const Icon=item.icon;return <button key={item.href} type="button" onClick={()=>{router.push(item.href);setSearch("");setOpen(null)}} className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left text-sm hover:bg-slate-100"><Icon size={17} className="shrink-0 text-slate-500"/>{item.label}</button>}):<p className="p-3 text-sm text-slate-500">Nothing found.</p>}</div>}
  </form>
  <div className="ml-auto flex items-center gap-1">
   <div className="relative">
    <button type="button" aria-label="Notifications" aria-expanded={open==="notifications"} onClick={()=>setOpen(open==="notifications"?null:"notifications")} className={`relative ${iconButton}`}><Bell size={20}/>{unread>0&&<span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500"/>}</button>
    {open==="notifications"&&<div className={popClass}><h2 className="mb-3 font-semibold">Notifications {unread>0&&<span className="ml-1 rounded-full bg-[var(--accent-50)] px-2 py-0.5 text-xs text-[var(--accent-700)]">{unread} unread</span>}</h2>{inboxNotices.length?<div className="max-h-80 space-y-3 overflow-auto">{inboxNotices.map(n=><div key={n.id} className={`border-b border-slate-100 pb-3 last:border-0 ${n.readAt?"opacity-70":""}`}><p className="text-sm font-semibold">{n.title}</p>{n.description&&<p className="mt-0.5 text-xs text-slate-500">{n.description}</p>}<p className="mt-1 text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</p><div className="mt-1.5 flex gap-3 text-xs">{!n.readAt&&<button type="button" onClick={()=>void markRead(n.id)} className="font-semibold text-[var(--accent-700)]">Mark read</button>}{n.href&&<Link href={n.href} className="font-semibold text-[var(--accent-700)]">Open</Link>}</div></div>)}</div>:<p className="text-slate-500">No notifications yet.</p>}</div>}
   </div>
   <div className="relative">
    <button type="button" aria-label="User menu" aria-expanded={open==="profile"} onClick={()=>setOpen(open==="profile"?null:"profile")} className="flex items-center gap-2 rounded-xl p-1 text-left hover:bg-slate-100"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-100)] text-sm font-semibold text-[var(--accent-700)]">{userName.trim().charAt(0).toUpperCase()||"U"}</span><ChevronDown size={15} className="hidden text-slate-500 sm:block"/></button>
    {open==="profile"&&<div className={popClass}><p className="truncate font-semibold">{userName}</p><p className="truncate text-xs text-slate-500">{roleName}</p><div className="mt-3 border-t border-slate-100 pt-2">{permissions.includes("settings.view")&&<Link href="/settings" className="flex items-center gap-2 rounded-xl p-2 hover:bg-slate-100"><Settings size={16}/>Settings</Link>}<button type="button" onClick={logout} className="flex w-full items-center gap-2 rounded-xl p-2 text-left text-red-600 hover:bg-red-50"><LogOut size={16}/>Log out</button></div><div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">{legalLinks.map(([label,href])=><Link key={href} href={href} className="hover:text-slate-900">{label}</Link>)}</div></div>}
   </div>
  </div>
 </header>;
}
