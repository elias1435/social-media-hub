"use client";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Search, Bell, CircleHelp, ChevronDown, CalendarDays, LogOut, ArrowLeft } from "lucide-react";
import { signOut } from "next-auth/react";
import { menuItems, permissionByRoute } from "@/components/layout/Sidebar";

type Page = {id:string;name:string};
type Notification = {id:string;title:string;description:string|null;href:string|null;readAt:string|null;createdAt:string};
type Props = {permissions:string[];systemAdmin:boolean;userName:string;roleName:string;pages:Page[];selectedPage:string;selectionKey:string;notifications:Notification[]};

const extraRoutes=[
 {label:"Create Facebook Post",href:"/facebook/create-post",permission:"facebook.posts.create"},
 {label:"Upload Facebook Video",href:"/facebook/upload-video",permission:"facebook.posts.publish"},
 {label:"Team / Users",href:"/team",permission:"users.manage"},
 {label:"Roles & Permissions",href:"/roles-permissions",permission:"roles.manage"},
 {label:"Activity Logs",href:"/activity-logs",permission:"activity_logs.view"},
 {label:"Connected Accounts",href:"/connected-accounts",permission:"social_accounts.view"},
 {label:"Settings",href:"/settings",permission:"settings.view"},
 {label:"Support Inbox",href:"/support/inbox",permission:"support.inbox.view"},
 {label:"Support Overview",href:"/support",permission:"support.inbox.view"},
 {label:"Support Settings",href:"/support/settings",permission:"support.ai.configure"},
 {label:"Support Catalog",href:"/support/catalog",permission:"support.ai.configure"},
];

export default function Header({permissions,systemAdmin,userName,roleName,pages,selectedPage,selectionKey,notifications}:Props){
 const router=useRouter(); const pathname=usePathname();
 const [search,setSearch]=useState("");
 const params=useSearchParams();
 const scopedRoutes=["/facebook/posts","/facebook/create-post","/facebook/upload-video","/facebook/comments","/facebook/messages","/content-planner","/analytics"];
 const pathId=pathname.match(/^\/facebook\/([^/]+)(?:\/(?:activity|settings|diagnostics))?$/)?.[1];
 const routePage=scopedRoutes.includes(pathname)?params.get("page"):pathId;
 const activePage=routePage==="all"&&["/analytics","/content-planner"].includes(pathname)?"all":pages.some(p=>p.id===routePage)?routePage!:selectedPage;
 useEffect(()=>{if(selectionKey&&pages.some(p=>p.id===routePage))document.cookie=selectionKey+"="+encodeURIComponent(routePage!)+"; Path=/; Max-Age=31536000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");},[routePage,selectionKey,pages]);
 function changePage(id:string){if(!selectionKey||!pages.some(p=>p.id===id))return;document.cookie=selectionKey+"="+encodeURIComponent(id)+"; Path=/; Max-Age=31536000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");const url=new URL(location.href);if(/^\/facebook\/[^/]+(?:\/(?:activity|settings|diagnostics))?$/.test(pathname)&&!["/facebook/posts","/facebook/create-post","/facebook/upload-video","/facebook/comments","/facebook/messages","/facebook/dashboard","/facebook/overview"].includes(pathname)){const suffix=pathname.split("/").slice(3).join("/");window.location.assign("/facebook/"+encodeURIComponent(id)+(suffix?"/"+suffix:""));return;}if(["/facebook/posts","/facebook/create-post","/facebook/upload-video","/facebook/comments","/facebook/messages","/content-planner","/analytics"].includes(pathname)){url.searchParams.set("page",id);window.location.assign(url.pathname+url.search);}else if(pathname==="/facebook/dashboard"){window.location.assign("/facebook/"+encodeURIComponent(id));}else window.location.reload();}
 const [open,setOpen]=useState<"search"|"notifications"|"help"|"profile"|"date"|null>(null);
 const [start,setStart]=useState("");
 const [end,setEnd]=useState("");
 const [inboxNotices,setInboxNotices]=useState(notifications);
 const unread=inboxNotices.filter(n=>!n.readAt).length;
 async function markRead(id:string){const res=await fetch("/api/notifications",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})});if(res.ok)setInboxNotices(old=>old.map(n=>n.id===id?{...n,readAt:new Date().toISOString()}:n));}
 const routes=useMemo(()=>[...menuItems.map(item=>({label:item.label,href:item.href,permission:permissionByRoute[item.href]})),...extraRoutes].filter(item=>permissions.includes(item.permission||"__not_allowed__")&&(systemAdmin||!["/team","/roles-permissions"].includes(item.href))), [permissions,systemAdmin]);
 const matching=useMemo(()=>routes.filter(item=>item.label.toLowerCase().includes(search.trim().toLowerCase())).slice(0,8),[routes,search]);
 useEffect(()=>{setOpen(null)},[pathname]);
 async function logout(){await signOut({redirect:false});window.location.href="/login";}
 const popClass="absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-xl";
 return <header className="sticky top-0 z-30 flex min-h-[72px] flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
  <button type="button" aria-label="Go back" title="Go back" onClick={()=>window.history.length>1?router.back():router.push("/")} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><ArrowLeft size={19}/></button>
  {pages.length>0&&<label className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"><span className="hidden sm:inline">Facebook Page</span><select aria-label="Active Facebook Page" className="max-w-[180px] bg-white text-sm text-slate-900 outline-none" value={activePage} onChange={e=>changePage(e.target.value)}>{activePage==="all"&&<option value="all" disabled>All Facebook Pages</option>}{pages.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
  <form onSubmit={e=>{e.preventDefault();if(matching[0]){router.push(matching[0].href);setSearch("");setOpen(null)}}} className="relative min-w-[140px] flex-1 lg:max-w-[470px]">
   <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"><Search size={18} className="shrink-0 text-slate-400"/><input aria-label="Search workspace pages" value={search} onFocus={()=>setOpen("search")} onChange={e=>{setSearch(e.target.value);setOpen("search")}} placeholder="Search features and pages…" className="min-w-0 w-full bg-transparent text-sm outline-none"/></label>
   {open==="search"&&search.trim()&&<div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">{matching.length?matching.map(item=><button key={item.href} type="button" onClick={()=>{router.push(item.href);setSearch("");setOpen(null)}} className="block w-full rounded-lg p-3 text-left text-sm hover:bg-slate-50">{item.label}</button>):<p className="p-3 text-sm text-slate-500">No permitted features found.</p>}</div>}
  </form>
  <div className="ml-auto flex items-center gap-1 sm:gap-2">
   <div className="relative">
    <button type="button" aria-label="Notifications" aria-expanded={open==="notifications"} onClick={()=>setOpen(open==="notifications"?null:"notifications")} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Bell size={20}/>{unread>0&&<span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500"/>}</button>
    {open==="notifications"&&<div className={popClass}><h2 className="mb-3 font-semibold">Notifications {unread>0&&<span className="ml-2 rounded-full bg-blue-100 px-2 py-1 text-xs text-blue-700">{unread} unread</span>}</h2>{inboxNotices.length?<div className="max-h-72 space-y-3 overflow-auto">{inboxNotices.map(n=><div key={n.id} className={`border-b border-slate-100 pb-2 ${n.readAt?"opacity-70":""}`}><p className="text-xs font-semibold">{n.title}</p>{n.description&&<p className="mt-1 text-xs text-slate-500">{n.description}</p>}<p className="mt-1 text-[10px] text-slate-400">{new Date(n.createdAt).toLocaleString()}</p><div className="mt-2 flex gap-3">{!n.readAt&&<button type="button" onClick={()=>void markRead(n.id)} className="font-semibold text-blue-700">Mark read</button>}{n.href&&<Link href={n.href} className="font-semibold text-blue-700">Open</Link>}</div></div>)}</div>:<p className="text-slate-500">No notifications yet.</p>}{permissions.includes("activity_logs.view")&&<Link className="mt-3 block font-semibold text-blue-600" href="/activity-logs">View activity log</Link>}</div>}
   </div>
   <div className="relative">
    <button type="button" aria-label="Help and information" aria-expanded={open==="help"} onClick={()=>setOpen(open==="help"?null:"help")} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><CircleHelp size={20}/></button>
    {open==="help"&&<div className={popClass}><h2 className="font-semibold">Help & information</h2><p className="mt-2 text-slate-500">Use Search to find features you have permission to access. Facebook actions require a connected Page and Meta approval.</p><Link href="/data-deletion" className="mt-3 block font-medium text-blue-600">Data deletion information</Link><Link href="/privacy-policy" className="mt-2 block font-medium text-blue-600">Privacy policy</Link></div>}
   </div>
   {(systemAdmin||permissions.includes("activity_logs.view"))&&<div className="relative">
    <button type="button" aria-label="Date range filter" aria-expanded={open==="date"} onClick={()=>setOpen(open==="date"?null:"date")} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs text-slate-600 hover:bg-slate-50"><CalendarDays size={18}/><span className="hidden xl:inline">Date range</span></button>
    {open==="date"&&<form onSubmit={e=>{e.preventDefault();if(start&&end&&start>end)return;router.push("/activity-logs?from="+encodeURIComponent(start)+"&to="+encodeURIComponent(end));setOpen(null)}} className={popClass}><h2 className="mb-3 font-semibold">Filter activity logs</h2><label className="block">From<input type="date" required value={start} onChange={e=>setStart(e.target.value)} className="mt-1 w-full rounded border border-slate-200 p-2"/></label><label className="mt-3 block">To<input type="date" required value={end} onChange={e=>setEnd(e.target.value)} className="mt-1 w-full rounded border border-slate-200 p-2"/></label>{start&&end&&start>end&&<p role="alert" className="mt-2 text-red-600">End must be after start.</p>}<button disabled={!start||!end||start>end} className="mt-4 w-full rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-50">Apply to activity logs</button></form>}
   </div>}
   <div className="relative">
    <button type="button" aria-label="User menu" aria-expanded={open==="profile"} onClick={()=>setOpen(open==="profile"?null:"profile")} className="flex items-center gap-2 rounded-lg p-1.5 text-left hover:bg-slate-100"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">{userName.trim().charAt(0).toUpperCase()||"U"}</span><span className="hidden max-w-32 sm:block"><span className="block truncate text-xs font-semibold text-slate-900">{userName}</span><span className="block truncate text-[11px] text-slate-500">{roleName}</span></span><ChevronDown size={15}/></button>
    {open==="profile"&&<div className={popClass}><p className="font-semibold">{userName}</p><p className="text-xs text-slate-500">{roleName}</p>{permissions.includes("settings.view")&&<Link href="/settings" className="mt-3 block rounded-lg p-2 hover:bg-slate-50">Settings</Link>}<button type="button" onClick={logout} className="mt-2 flex w-full items-center gap-2 rounded-lg p-2 text-left text-red-600 hover:bg-red-50"><LogOut size={16}/>Log out</button></div>}
   </div>
  </div>
 </header>;
}
