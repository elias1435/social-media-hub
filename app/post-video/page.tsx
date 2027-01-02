import { moduleOffPage } from "@/lib/modules/page";
import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
const actions=[{name:"Facebook text and images",description:"Publish a text or image post, or schedule a text or video post.",href:"/facebook/create-post",available:true},{name:"Facebook posts",description:"Browse posts from connected Pages.",href:"/facebook/posts",available:true},{name:"Facebook Video",description:"Upload or schedule an MP4/MOV video using resumable transfers. Reels require a separate Meta publishing flow.",href:"/facebook/upload-video",available:true},{name:"Content Planner",description:"View publishing activity and available scheduling tools.",href:"/content-planner",available:true}];
export default async function PostVideo(){
  const off = await moduleOffPage("facebook");
  if (off) return off;
  return <AppShell><PageHeader title="Post / Video" description="Choose an available publishing workflow."/><div className="grid gap-4 md:grid-cols-2">{actions.map(a=><div key={a.name} className="rounded-xl border border-slate-200 bg-white p-6"><div className="flex items-center justify-between gap-2"><h3 className="font-bold">{a.name}</h3><span className={a.available?"text-xs font-semibold text-green-700":"text-xs text-amber-700"}>{a.available?"Available":"Coming later"}</span></div><p className="mt-2 text-sm text-slate-500">{a.description}</p><Link href={a.href} className="mt-5 inline-block rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-700">Open</Link></div>)}</div></AppShell>}
