import "server-only";
import { prisma } from "@/lib/prisma";
import { moduleOfPermission } from "@/lib/modules/registry";
import { hasModule } from "@/lib/modules/server";

export async function hasOrgPermission(userId:string,organizationId:string,key:string):Promise<boolean>{
 if(!userId||!organizationId||!key)return false;
 const membership=await prisma.membership.findUnique({
  where:{organizationId_userId:{organizationId,userId}},
  select:{roleId:true},
 });
 if(!membership)return false;
 const match=await prisma.rolePermission.findFirst({
  where:{roleId:membership.roleId,permission:{key}},
  select:{roleId:true},
 });
 if(!match)return false;
 // A role permission only counts while the company has the module it belongs to.
 const moduleKey=moduleOfPermission(key);
 return moduleKey===null||hasModule(organizationId,moduleKey);
}
