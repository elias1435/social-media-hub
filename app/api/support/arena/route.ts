import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { fail, forbidden } from "@/lib/support/http";
import { resolveCandidates } from "@/lib/ai/router";
import { knowledgeChecklist } from "@/lib/support/knowledge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?accountId= → tappable sample questions built from the catalog (no AI call), provider readiness, checklist.
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.aiConfigure, "ai_care");
  if (!access) return forbidden();
  const accountId = req.nextUrl.searchParams.get("accountId") ?? "";
  const account = await prisma.socialAccount.findFirst({ where: { id: accountId, organizationId: access.organizationId, platform: { in: ["FACEBOOK", "WHATSAPP"] } }, select: { id: true } });
  if (!account) return fail("Choose a page or number", 404);
  const scope = { organizationId: access.organizationId, socialAccountId: account.id };
  const [items, providers, checklist] = await Promise.all([
    prisma.catalogItem.findMany({ where: { organizationId: access.organizationId, active: true, OR: [{ socialAccountId: null }, { socialAccountId: account.id }] }, orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }], take: 3, select: { name: true } }),
    resolveCandidates("chat_reply", access.organizationId, account.id),
    knowledgeChecklist(scope),
  ]);
  const suggestions = [
    ...items.map((i, n) => (n % 2 === 0 ? `${i.name} er dam koto?` : `What is the price of ${i.name}?`)),
    "Delivery charge koto?",
    "Payment kivabe korbo?",
    "Apnader dokan kothay?",
    "আমি একজন মানুষের সাথে কথা বলতে চাই",
  ];
  return NextResponse.json({ suggestions, providerReady: providers.length > 0, checklist });
}
