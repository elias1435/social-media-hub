import { moduleOffPage } from "@/lib/modules/page";
import {preferredPage} from "@/lib/workspace-page";
import PageNavigation from "@/components/facebook/PageNavigation";
import PostCard from "@/components/facebook/PostCard";
import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import PageHeader from "@/components/ui/PageHeader";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { decryptToken,graphGet } from "@/lib/meta-connection";
export const dynamic="force-dynamic";
type Post={id:string;message?:string;created_time?:string;permalink_url?:string;full_picture?:string;status_type?:string};
export default async function Posts({searchParams}:{searchParams:Promise<{page?:string}>}){
  const off = await moduleOffPage("facebook");
  if (off) return off;
 const session=await auth();const params=await searchParams;
 const pages=session?.user?.organizationId?await prisma.socialAccount.findMany({where:{organizationId:session.user.organizationId,platform:"FACEBOOK",status:"CONNECTED"},select:{id:true,name:true,externalAccountId:true,accessTokenCiphertext:true}}):[];
 const preferred=await preferredPage(session?.user?.id,session?.user?.organizationId);
 const selected=pages.find(p=>p.id===(params.page||preferred))||pages[0];
 let posts:Post[]=[];let error="";
 if(selected?.accessTokenCiphertext){try{const token=decryptToken(selected.accessTokenCiphertext);const data=await graphGet<{data?:Post[]}>("/"+selected.externalAccountId+"/posts",token,{fields:"id,message,created_time,permalink_url,full_picture,status_type",limit:"40"});posts=data.data||[];}catch(e){error=e instanceof Error?e.message:"Could not load Page posts";}}
 return <AppShell><PageHeader title="Facebook Posts" description="Actual published content from your connected Pages." action={<Link href={selected?"/facebook/create-post?page="+selected.id:"/facebook/create-post"} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">+ Create Post</Link>}/>
 {selected&&<PageNavigation accountId={selected.id} active="all-posts"/>}<div className="rounded-xl border border-slate-200 bg-white shadow-sm">{pages.length===0&&<p className="border-b border-slate-200 p-5"><Link className="text-sm text-blue-600" href="/connected-accounts/meta">Connect Facebook first</Link></p>}
 {error?<p className="m-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">Meta returned an error: {error}</p>:posts.length===0?<p className="p-8 text-sm text-slate-500">No published posts returned for this Page.</p>:<div className="divide-y divide-slate-100">{posts.map(p=><PostCard key={p.id} post={p} />)}</div>}</div></AppShell>;
}
