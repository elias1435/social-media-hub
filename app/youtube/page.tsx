import { moduleOffPage } from "@/lib/modules/page";
import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import StatusBadge from "@/components/ui/StatusBadge";
import DemoAvatar from "@/components/ui/DemoAvatar";
const channels=[["Ashik International","58,770"],["Geo Market BD","24,520"],["Ashik Tech World","18,420"],["Farm Solution BD","12,000"],["Geo Power TV","9,220"],["Poultry Tips BD","7,540"],["Erosion Solution","5,580"],["Ashik Vlogs","3,420"]];
export default async function Youtube(){
  const off = await moduleOffPage("youtube");
  if (off) return off;
  return <AppShell><PageHeader title="YouTube Channels" description="Manage connected YouTube channels and publishing." action={<Link href="/youtube/upload" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white">+ Upload Video</Link>}/><Panel><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-3">#</th><th className="px-5 py-3">Channel Name</th><th className="px-5 py-3">Subscribers</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{channels.map((r,i)=><tr key={r[0]}><td className="px-5 py-4">{i+1}</td><td className="px-5 py-4"><div className="flex items-center gap-3"><DemoAvatar name={r[0]}/><span className="font-medium">{r[0]}</span></div></td><td className="px-5 py-4">{r[1]}</td><td className="px-5 py-4"><StatusBadge>Connected</StatusBadge></td><td className="px-5 py-4 text-right"><Link href="/youtube/comments" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-blue-600">Manage</Link></td></tr>)}</tbody></table></div></Panel></AppShell>}
