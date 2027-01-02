import { moduleOffPage } from "@/lib/modules/page";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { graphGet } from "@/lib/meta-connection";
import CampaignActions from "@/components/ads/CampaignActions";
export const dynamic = "force-dynamic";
type Account={id:string;name?:string;account_id?:string;currency?:string};
type Campaign={id:string;name?:string;objective?:string;optimization_goal?:string;effective_status?:string};
type Insight={campaign_id?:string;adset_id?:string;ad_id?:string;spend?:string;impressions?:string;clicks?:string;reach?:string};
export default async function Ads({searchParams}:{searchParams:Promise<{account?:string;view?:string}>}){
  const off = await moduleOffPage("ads");
  if (off) return off;
 const session=await auth();
 if(!session?.user)redirect("/login");
 if(!session.user.isSystemAdmin)return <AppShell><PageHeader title="Meta Ads Manager" description="Administrator access required."/><div className="rounded-xl border border-amber-200 bg-white p-6 text-sm">Only a system administrator can access server-authorized Ads Manager data. Ad accounts are not yet assigned to individual organizations.</div></AppShell>;
 const {account,view}=await searchParams;
 const level=view==="adsets"?"adsets":view==="ads"?"ads":"campaigns";
 const insightLevel=level==="adsets"?"adset":level==="ads"?"ad":"campaign";
 const idField=level==="adsets"?"adset_id":level==="ads"?"ad_id":"campaign_id";
 const token=process.env.META_ADS_ACCESS_TOKEN;
 let accounts:Account[]=[];let campaigns:Campaign[]=[];let insights:Insight[]=[];let error="";
 if(token){
  try{
   const data=await graphGet<{data?:Account[]}>("/me/adaccounts",token,{fields:"id,name,account_id,currency",limit:"100"});accounts=data.data||[];
  }catch(e){error="Meta could not retrieve ad accounts. Verify the system user token, ads_read permission and assigned ad account.";}
 }
 const chosen=accounts.find(a=>a.id===account)||accounts[0];
 if(token&&chosen){
  try{
   const [data,report]=await Promise.all([graphGet<{data?:Campaign[]}>("/"+chosen.id+"/"+level,token,{fields:level==="campaigns"?"id,name,objective,effective_status":level==="adsets"?"id,name,optimization_goal,effective_status":"id,name,effective_status",limit:"100"}),
   graphGet<{data?:Insight[]}>("/"+chosen.id+"/insights",token,{fields:idField+",spend,impressions,reach,clicks",level:insightLevel,date_preset:"last_30d",limit:"100"})]);
   campaigns=data.data||[];insights=report.data||[];
  }catch(e){error="Meta could not retrieve records or insights. Check the selected account permissions and try again.";}
 }
 return <AppShell><PageHeader title="Meta Ads Manager" description="Live Meta Marketing API reporting with administrator-confirmed campaign controls."/>
 {!token?<div className="rounded-xl border border-amber-200 bg-white p-6"><h2 className="font-bold">Ads Manager authorization required</h2><p className="mt-3 text-sm leading-6 text-slate-600">Configure the META_ADS_ACCESS_TOKEN server environment variable using a token granted ads_read for the authorized ad accounts. The existing Page connection alone does not necessarily grant ad account access.</p><Link className="mt-4 inline-block text-sm font-semibold text-blue-600" href="/facebook">Manage Pages</Link></div>:
 <div className="space-y-5">{process.env.META_ADS_LIVE_CHANGES_ENABLED!=="true"&&<p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Live changes are disabled in this server environment. Configure META_ADS_LIVE_CHANGES_ENABLED=true and a strict META_ADS_ALLOWED_ACCOUNT_IDS allowlist after confirming ads_management access. Reporting remains read-only.</p>}{error&&<p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</p>}
 <div className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Ad Accounts</h2>{accounts.length?<div className="mt-3 flex flex-wrap gap-2">{accounts.map(a=><Link key={a.id} href={"/ads-manager?account="+encodeURIComponent(a.id)+"&view="+level} className={chosen?.id===a.id?"rounded-lg bg-blue-600 px-3 py-2 text-sm text-white":"rounded-lg border border-slate-200 px-3 py-2 text-sm"}>{a.name||a.id}</Link>)}</div>:<p className="mt-3 text-sm text-slate-500">No ad accounts returned. Verify the system user has been assigned the advertising account in Meta Business Settings.</p>}</div>
 {chosen&&<div className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-100 p-5"><h2 className="font-semibold">{level==="campaigns"?"Campaigns":level==="adsets"?"Ad Sets":"Ads"}: {chosen.name||chosen.id}</h2><div className="mt-3 flex gap-2">{["campaigns","adsets","ads"].map(v=><Link key={v} href={"/ads-manager?account="+encodeURIComponent(chosen.id)+"&view="+v} className={level===v?"rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white":"rounded-lg border border-slate-200 px-3 py-2 text-xs"}>{v==="campaigns"?"Campaigns":v==="adsets"?"Ad Sets":"Ads"}</Link>)}</div></div><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-3">Campaign</th><th className="px-5 py-3">Objective</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Spend (30d)</th><th className="px-5 py-3">Impressions</th><th className="px-5 py-3">Clicks</th><th className="px-5 py-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{campaigns.map(c=><tr key={c.id}><td className="px-5 py-4">{c.name||c.id}</td><td className="px-5 py-4">{c.objective||c.optimization_goal||"—"}</td><td className="px-5 py-4">{c.effective_status||"Unknown"}</td><td className="px-5 py-4">{insights.find(i=>(level==="adsets"?i.adset_id:level==="ads"?i.ad_id:i.campaign_id)===c.id)?.spend??"—"} {chosen.currency||""}</td><td className="px-5 py-4">{insights.find(i=>(level==="adsets"?i.adset_id:level==="ads"?i.ad_id:i.campaign_id)===c.id)?.impressions??"—"}</td><td className="px-5 py-4">{insights.find(i=>(level==="adsets"?i.adset_id:level==="ads"?i.ad_id:i.campaign_id)===c.id)?.clicks??"—"}</td><td className="px-5 py-4"><div className="space-y-2"><a className="text-blue-600" target="_blank" rel="noopener noreferrer" href={"https://adsmanager.facebook.com/adsmanager/manage/campaigns?act="+encodeURIComponent(chosen.account_id||"")}>Open in Meta</a>{level==="campaigns"&&process.env.META_ADS_LIVE_CHANGES_ENABLED==="true"&&<CampaignActions accountId={chosen.id} campaignId={c.id} currency={chosen.currency||"currency"}/>}</div></td></tr>)}</tbody></table>{!campaigns.length&&<p className="p-5 text-sm text-slate-500">No records returned for this view.</p>}</div>}</div>}
 </AppShell>;
}
