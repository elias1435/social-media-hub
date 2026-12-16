import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hasOrgPermission } from "@/lib/permissions";
import { decryptToken } from "@/lib/meta-connection";
import { listTemplates, createTemplate } from "@/lib/whatsapp";

export const runtime = "nodejs";

async function loadAccount(accountId: string, permission: string) {
  const session = await auth();
  const userId = session?.user?.id;
  const organizationId = session?.user?.organizationId;
  if (!userId || !organizationId) return { error: "Unauthorized", status: 401 } as const;
  if (!(await hasOrgPermission(userId, organizationId, permission))) return { error: "Forbidden", status: 403 } as const;
  const account = await prisma.socialAccount.findFirst({
    where: { id: accountId, organizationId, platform: "WHATSAPP", status: "CONNECTED" },
  });
  const wabaId = (account?.metadata as { wabaId?: string } | null)?.wabaId;
  if (!account?.accessTokenCiphertext || !wabaId) return { error: "Number not connected", status: 404 } as const;
  return { token: decryptToken(account.accessTokenCiphertext), wabaId } as const;
}

export async function GET(req: NextRequest) {
  const accountId = req.nextUrl.searchParams.get("accountId") ?? "";
  const r = await loadAccount(accountId, "whatsapp.messages.view");
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  try {
    const result = await listTemplates(r.wabaId, r.token);
    return NextResponse.json({ templates: result.data ?? [] });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load templates" }, { status: 502 });
  }
}

// Body: { accountId, name, language, category, bodyText, examples: string[] }
export async function POST(req: NextRequest) {
  const { accountId, name, language, category, bodyText, examples } = await req.json();
  if (!accountId || !name || !language || !category || !bodyText) {
    return NextResponse.json({ error: "name, language, category and body text are required" }, { status: 400 });
  }
  if (!["UTILITY", "MARKETING"].includes(String(category))) {
    return NextResponse.json({ error: "Category must be UTILITY or MARKETING" }, { status: 400 });
  }
  const r = await loadAccount(String(accountId), "whatsapp.templates.manage");
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });

  const bodyComponent: Record<string, unknown> = { type: "BODY", text: String(bodyText) };
  const ex = Array.isArray(examples) ? examples.map((x: unknown) => String(x)).filter(Boolean) : [];
  if (ex.length) bodyComponent.example = { body_text: [ex] };

  try {
    const created = await createTemplate(r.wabaId, r.token, {
      name: String(name).toLowerCase().replace(/[^a-z0-9_]/g, "_"),
      language: String(language),
      category: String(category),
      components: [bodyComponent],
    });
    return NextResponse.json({ ok: true, ...created });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not create template" }, { status: 502 });
  }
}
