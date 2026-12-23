import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { BarChart3, CalendarDays, ScrollText, FileText, Inbox, LayoutDashboard, MessagesSquare, PenSquare, Settings, Stethoscope } from "lucide-react";
type Item = { label:string; href:string; icon:typeof LayoutDashboard; permission:string };
export default async function PageNavigation({ accountId, active="overview" }: {accountId:string;active?:string}) {
 const session=await auth();
 const org=session?.user?.organizationId;const userId=session?.user?.id;
 const grants=org&&userId?await prisma.rolePermission.findMany({where:{role:{memberships:{some:{organizationId:org,userId}}}},select:{permission:{select:{key:true}}}}):[];
 const permissions=new Set(grants.map(p=>p.permission.key));
 const allowed=(key:string)=>Boolean(session?.user?.isSystemAdmin)||permissions.has(key);
 const id=encodeURIComponent(accountId);
 const items:Item[]=[
  {label:"Overview",permission:"facebook.pages.view",href:"/facebook/"+id,icon:LayoutDashboard},
  {label:"All Posts",permission:"facebook.posts.view",href:"/facebook/posts?page="+id,icon:FileText},
  {label:"Create Post",permission:"facebook.posts.create",href:"/facebook/create-post?page="+id,icon:PenSquare},
  {label:"Comments",permission:"facebook.comments.view",href:"/facebook/comments?page="+id,icon:MessagesSquare},
  {label:"Inbox",permission:"support.inbox.view",href:"/support/inbox?account="+id,icon:Inbox},
  {label:"Analytics",permission:"analytics.view",href:"/analytics?page="+id,icon:BarChart3},
  {label:"Planner",permission:"facebook.posts.view",href:"/content-planner?page="+id,icon:CalendarDays},
  {label:"Activity",permission:"activity_logs.view",href:"/facebook/"+id+"/activity",icon:ScrollText},
  {label:"Settings",permission:"social_accounts.manage",href:"/facebook/"+id+"/settings",icon:Settings},
  {label:"Diagnostics",permission:"social_accounts.view",href:"/facebook/"+id+"/diagnostics",icon:Stethoscope},
 ];
 // Video and Reels are chosen inside Create Post, so that page keeps the Create Post tab lit.
 const activeLabel=active==="video-/-reels"?"create-post":active;
 const current=(item:Item)=>item.label.toLowerCase().replaceAll(" ","-")===activeLabel;
 return <nav aria-label="Facebook Page tools" className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
  {items.filter(item=>allowed(item.permission)).map(item=>{const Icon=item.icon;const selected=current(item);return <Link key={item.label} href={item.href} aria-current={selected?"page":undefined} className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium ${selected?"border-[var(--accent-600)] text-[var(--accent-700)]":"border-transparent text-slate-500 hover:text-slate-900"}`}><Icon size={16}/>{item.label}</Link>})}
 </nav>;
}
