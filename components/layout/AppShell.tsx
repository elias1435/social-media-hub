import type { ReactNode } from "react";
import Header from "@/components/layout/Header";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {preferredPage} from "@/lib/workspace-page";
import { activeModules, offModules } from "@/lib/modules/server";
import { MODULE_KEYS, moduleOfPermission } from "@/lib/modules/registry";
import ShellFrame from "@/components/layout/ShellFrame";
import SettingsTabs from "@/components/layout/SettingsTabs";
import { getUiPreferences } from "@/lib/appearance";
import { accentVars } from "@/lib/appearance-presets";
import type { CSSProperties } from "react";

export default async function AppShell({ children }: { children: ReactNode }) {
  const session = await auth();
  const user = session?.user;
  const org = user?.organizationId;
  const [rolePermissions, pages, notifications, preferred, active] = org && user ? await Promise.all([
    prisma.rolePermission.findMany({where:{role:{memberships:{some:{organizationId:org,userId:user.id}}}},select:{permission:{select:{key:true}}}}),
    prisma.socialAccount.findMany({where:{organizationId:org,platform:"FACEBOOK",status:"CONNECTED"},select:{id:true,name:true},orderBy:{name:"asc"}}),
    prisma.notification.findMany({where:{organizationId:org,userId:user.id},orderBy:{createdAt:"desc"},take:15,select:{id:true,title:true,description:true,href:true,readAt:true,createdAt:true}}),
    preferredPage(user.id,org),
    activeModules(org),
  ]) : [[], [], [], undefined, [...MODULE_KEYS]];
  const off = offModules(active);
  const permissions = rolePermissions.map(p=>p.permission.key).filter(key=>{const m=moduleOfPermission(key);return !m||active.includes(m);});
  if(user?.isSystemAdmin) permissions.push("users.manage","roles.manage");
  const selectedPage=pages.find(p=>p.id===preferred)?.id||pages[0]?.id||"";
  const ui=await getUiPreferences();
  return (
    <div className="min-h-screen bg-background text-slate-900" style={accentVars(ui.accent) as CSSProperties}>
      <ShellFrame companyName={user?.organizationName || "Social Media Hub"} permissions={permissions} systemAdmin={Boolean(user?.isSystemAdmin)} initialCollapsed={ui.sidebarCollapsed} offModules={off}>
        <Header permissions={permissions} systemAdmin={Boolean(user?.isSystemAdmin)} userName={user?.name || "User"} roleName={user?.roleName || "Member"} pages={pages} selectedPage={selectedPage} selectionKey={org&&user?"hub-page-"+org+"-"+user.id:""} notifications={notifications.map(n=>({id:n.id,title:n.title,description:n.description,href:n.href,readAt:n.readAt?.toISOString()||null,createdAt:n.createdAt.toISOString()}))} />
        <main className="w-full flex-1 p-4 sm:p-6"><SettingsTabs permissions={permissions} systemAdmin={Boolean(user?.isSystemAdmin)} />{org ? children : <div role="status" className="rounded-xl border border-amber-200 bg-white p-6 text-sm">Your access is paused. Ask your administrator for help.</div>}</main>
      </ShellFrame>
    </div>
  );
}
