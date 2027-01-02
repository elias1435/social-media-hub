import { moduleOffPage } from "@/lib/modules/page";
import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
export default async function CreateCampaign(){
  const off = await moduleOffPage("ads");
  if (off) return off;
  return <AppShell><PageHeader title="Create Meta Campaign" description="Campaign creation is not enabled in Social Media Hub yet."/><div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-7"><h2 className="font-bold">Create campaigns through Meta Ads Manager</h2><p className="mt-3 text-sm leading-6 text-slate-600">This application currently offers read-only campaign reporting when an ads_read token is configured. Editing and creating campaigns requires ads_management permission and a reviewed workflow for budgets, billing, audiences, creatives and confirmation. The old wizard was only a demo and has been removed.</p><a href="https://adsmanager.facebook.com/" target="_blank" rel="noopener noreferrer" className="mt-5 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Open Meta Ads Manager</a><Link href="/ads-manager" className="ml-4 text-sm font-semibold text-blue-600">Back to reports</Link></div></AppShell>;}
