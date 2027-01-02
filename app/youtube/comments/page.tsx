import { moduleOffPage } from "@/lib/modules/page";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import DemoAvatar from "@/components/ui/DemoAvatar";
const rows=[["Rasel Khan","ভিডিও খুব ভালো হয়েছে","10m ago"],["Mitu Akter","দাম কত?","25m ago"],["Shahadat Hossain","যোগাযোগ নাম্বার দিবেন?","1h ago"],["Farid Uddin","বাংলাদেশে সব জায়গায় পাওয়া যায়?","2h ago"],["Tania Rahman","আরও ভিডিও দিন","3h ago"]];
export default async function YoutubeComments(){
  const off = await moduleOffPage("youtube");
  if (off) return off;
  return <AppShell><PageHeader title="YouTube Comments" description="Review and reply to comments from connected channels."/><Panel><div className="grid gap-3 border-b border-slate-200 p-4 md:grid-cols-2"><select className="rounded-lg border border-slate-200 px-3 py-2 text-sm"><option>Ashik International</option></select><select className="rounded-lg border border-slate-200 px-3 py-2 text-sm"><option>All Videos</option></select></div><div className="divide-y divide-slate-100">{rows.map(r=><div key={r[0]} className="flex items-center gap-4 px-5 py-4"><DemoAvatar name={r[0]}/><div className="flex-1"><p className="text-sm font-semibold">{r[0]}</p><p className="mt-1 text-sm text-slate-600">{r[1]}</p></div><span className="text-xs text-slate-400">{r[2]}</span><button className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Reply</button></div>)}</div></Panel></AppShell>}
