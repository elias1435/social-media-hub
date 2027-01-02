import { moduleOffPage } from "@/lib/modules/page";
import AppShell from "@/components/layout/AppShell";
import NoAccess from "@/components/support/NoAccess";
import InboxClient from "@/components/support/inbox/InboxClient";
import { getSupportAccess } from "@/lib/support/permissions";
import { supportAccountOptions } from "@/lib/support/accounts";
import { getUiPreferences } from "@/lib/appearance";
import { translator } from "@/lib/support/strings";

export const dynamic = "force-dynamic";

export default async function SupportInboxPage({ searchParams }: { searchParams: Promise<{ c?: string; account?: string; tab?: string }> }) {
  const off = await moduleOffPage("inbox");
  if (off) return off;
  const access = await getSupportAccess();
  if (!access) return <NoAccess title="Support Inbox" permission="support.inbox.view" />;
  const [{ c, account, tab }, accounts, prefs] = await Promise.all([searchParams, supportAccountOptions(access.organizationId), getUiPreferences()]);
  const t = translator(prefs.locale);
  const banners = [];
  if (accounts.some((a) => a.channel === "FACEBOOK")) banners.push({ id: "messenger-pending", text: t("messengerPending") });
  if (accounts.some((a) => a.channel === "INSTAGRAM")) banners.push({ id: "instagram-pending", text: t("instagramPending") });
  return (
    <AppShell>
      <InboxClient accounts={accounts} canReply={access.canReply} initialLocale={prefs.locale} initialConversationId={typeof c === "string" ? c : ""}
        initialAccountId={typeof account === "string" ? account : ""}
        initialTab={tab === "comments" || tab === "unreplied" || tab === "orders" || tab === "tickets" ? tab : undefined}
        banners={banners}
      />
    </AppShell>
  );
}
