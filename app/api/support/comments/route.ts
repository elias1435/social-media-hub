import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import { decryptToken, graphGet } from "@/lib/meta-connection";
import { getSupportAccess } from "@/lib/support/permissions";
import { forbidden } from "@/lib/support/http";
import { hasModule } from "@/lib/modules/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type GraphFrom = { id?: string; name?: string };
type GraphReply = { id: string; message?: string; created_time?: string; from?: GraphFrom };
type GraphComment = GraphReply & { permalink_url?: string; is_hidden?: boolean; comment_count?: number; comments?: { data?: GraphReply[] } };
type GraphPost = { id: string; message?: string; created_time?: string; permalink_url?: string; full_picture?: string; comments?: { data?: GraphComment[] } };

const MAX_PAGES = 10;
const FIELDS =
  "id,message,created_time,permalink_url,full_picture," +
  "comments.limit(25).order(reverse_chronological){id,message,created_time,from,permalink_url,is_hidden,comment_count,comments.limit(10){id,message,created_time,from}}";

// Facebook comments for the inbox Comments tab, read live from the Graph API (no copies stored).
// GET ?account=<socialAccountId> limits to one Page; otherwise every connected Page (max 10).
export async function GET(req: NextRequest) {
  const access = await getSupportAccess();
  if (!access) return forbidden();
  if (!(await hasModule(access.organizationId, "facebook"))) return NextResponse.json({ error: "Facebook is switched off for your company." }, { status: 403 });
  const isAdmin = access.isSystemAdmin;
  const [canView, canReply] = await Promise.all([
    isAdmin || hasOrgPermission(access.userId, access.organizationId, "facebook.comments.view"),
    isAdmin || hasOrgPermission(access.userId, access.organizationId, "facebook.comments.reply"),
  ]);
  if (!canView) return NextResponse.json({ error: "Your role does not include facebook.comments.view." }, { status: 403 });

  const account = req.nextUrl.searchParams.get("account");
  const pages = await prisma.socialAccount.findMany({
    where: { organizationId: access.organizationId, platform: "FACEBOOK", status: "CONNECTED", ...(account ? { id: account } : {}) },
    select: { id: true, name: true, externalAccountId: true, accessTokenCiphertext: true },
    orderBy: { name: "asc" },
    take: MAX_PAGES,
  });

  const errors: string[] = [];
  const results = await Promise.all(
    pages.map(async (page) => {
      if (!page.accessTokenCiphertext) return [];
      try {
        const token = decryptToken(page.accessTokenCiphertext);
        const feed = await graphGet<{ data?: GraphPost[] }>("/" + page.externalAccountId + "/posts", token, { fields: FIELDS, limit: "10" });
        return (feed.data ?? []).flatMap((post) =>
          (post.comments?.data ?? []).map((c) => {
            const replies = (c.comments?.data ?? []).map((r) => ({
              id: r.id,
              message: r.message ?? "",
              createdTime: r.created_time ?? null,
              fromName: r.from?.name ?? "Facebook user",
              fromPage: r.from?.id === page.externalAccountId,
            }));
            return {
              id: c.id,
              accountId: page.id,
              pageName: page.name,
              message: c.message ?? "",
              createdTime: c.created_time ?? null,
              fromName: c.from?.name ?? "Facebook user",
              fromPage: c.from?.id === page.externalAccountId,
              permalink: c.permalink_url ?? null,
              hidden: Boolean(c.is_hidden),
              replyCount: c.comment_count ?? replies.length,
              replied: replies.some((r) => r.fromPage),
              replies,
              post: { id: post.id, message: post.message ?? "", permalink: post.permalink_url ?? null, picture: post.full_picture ?? null, createdTime: post.created_time ?? null },
            };
          }),
        );
      } catch (e) {
        errors.push(page.name + ": " + (e instanceof Error ? e.message : "Meta could not load comments"));
        return [];
      }
    }),
  );

  const comments = results
    .flat()
    .filter((c) => !c.fromPage)
    .sort((a, b) => (b.createdTime ?? "").localeCompare(a.createdTime ?? ""));
  return NextResponse.json({ comments, errors, canReply });
}
