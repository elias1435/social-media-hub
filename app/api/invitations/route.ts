import { NextRequest,NextResponse } from "next/server";
import { auth } from "@/auth";
import { inviteUser } from "@/lib/invitations";
const error=(message:string,status=400)=>NextResponse.json({error:message},{status});
export async function POST(request:NextRequest){
 const session=await auth();
 if(!session?.user?.isSystemAdmin||!session.user.organizationId)return error("Forbidden",403);
 const data=await request.json().catch(()=>null);
 const result=await inviteUser({organizationId:session.user.organizationId,invitedById:session.user.id,name:data?.name,email:data?.email,roleId:data?.roleId});
 if(!result.ok)return error(result.error,result.status);
 return NextResponse.json({ok:true,message:"Invitation sent. The recipient can set their own password."});
}
