import "server-only";
import { prisma } from "@/lib/prisma";
import { rangeFor } from "@/lib/support/orders";

// Support dashboard numbers (brief §4.6). Everything is computed from stored messages, orders and AI usage.

const SOLD = { notIn: ["LEAD", "CANCELLED", "REFUNDED"] as ("LEAD" | "CANCELLED" | "REFUNDED")[] };

/** Minutes the timezone is ahead of UTC right now (Asia/Dhaka = 360). */
function tzOffsetMinutes(timezone: string) {
  try {
    const now = new Date();
    const local = new Date(now.toLocaleString("en-US", { timeZone: timezone }));
    const utc = new Date(now.toLocaleString("en-US", { timeZone: "UTC" }));
    return Math.round((local.getTime() - utc.getTime()) / 60000);
  } catch {
    return 360;
  }
}

function localDay(d: Date, offset: number) {
  return new Date(d.getTime() + offset * 60000).toISOString().slice(0, 10);
}

export type SupportAnalytics = Awaited<ReturnType<typeof supportAnalytics>>;

export async function supportAnalytics(organizationId: string, opts: { includeTeam: boolean }) {
  const timezone = (await prisma.organizationSetting.findUnique({ where: { organizationId }, select: { timezone: true } }))?.timezone || "Asia/Dhaka";
  const offset = tzOffsetMinutes(timezone);
  const today = rangeFor("today", null, null, timezone).gte!;
  const day = 86_400_000;
  const since7 = new Date(today.getTime() - 6 * day);
  const since30 = new Date(today.getTime() - 29 * day);
  const since90 = new Date(today.getTime() - 89 * day);
  const monthStart = new Date(Date.UTC(new Date(Date.now() + offset * 60000).getUTCFullYear(), new Date(Date.now() + offset * 60000).getUTCMonth(), 1) - offset * 60000);

  const [ordersToday, customersToday, perf, daily, hours, topItems, topCustomers, usage] = await Promise.all([
    prisma.supportOrder.aggregate({ where: { organizationId, status: SOLD, createdAt: { gte: today } }, _count: { _all: true }, _sum: { total: true } }),
    prisma.supportMessage.findMany({ where: { organizationId, direction: "IN", timestamp: { gte: today } }, distinct: ["conversationId"], select: { conversationId: true } }),
    prisma.supportMessage.groupBy({ by: ["senderType"], where: { organizationId, timestamp: { gte: since7 } }, _count: { _all: true } }),
    prisma.$queryRaw<Array<{ d: string; dir: string; n: bigint }>>`
      SELECT DATE_FORMAT(DATE_ADD(\`timestamp\`, INTERVAL ${offset} MINUTE), '%Y-%m-%d') AS d, \`direction\` AS dir, COUNT(*) AS n
      FROM \`SupportMessage\` WHERE \`organizationId\` = ${organizationId} AND \`timestamp\` >= ${since30}
      GROUP BY d, dir`,
    prisma.$queryRaw<Array<{ wd: number; h: number; n: bigint }>>`
      SELECT DAYOFWEEK(DATE_ADD(\`timestamp\`, INTERVAL ${offset} MINUTE)) AS wd, HOUR(DATE_ADD(\`timestamp\`, INTERVAL ${offset} MINUTE)) AS h, COUNT(*) AS n
      FROM \`SupportMessage\` WHERE \`organizationId\` = ${organizationId} AND \`direction\` = 'IN' AND \`timestamp\` >= ${since90}
      GROUP BY wd, h`,
    prisma.supportOrderItem.groupBy({ by: ["name"], where: { order: { organizationId, status: SOLD, createdAt: { gte: monthStart } } }, _sum: { quantity: true, lineTotal: true }, orderBy: { _sum: { lineTotal: "desc" } }, take: 5 }),
    prisma.supportOrder.groupBy({ by: ["phone"], where: { organizationId, status: SOLD, createdAt: { gte: monthStart }, phone: { not: null } }, _sum: { total: true }, _count: { _all: true }, orderBy: { _sum: { total: "desc" } }, take: 5 }),
    prisma.aiUsage.aggregate({ where: { organizationId, sandbox: false, createdAt: { gte: monthStart } }, _sum: { estimatedCostUsd: true, inputTokens: true, outputTokens: true }, _count: { _all: true } }),
  ]);

  const count = (t: string) => perf.find((p) => p.senderType === t)?._count._all ?? 0;
  const aiReplies = count("AI");
  const staffReplies = count("STAFF") + count("PHONE");
  const days: Array<{ day: string; in: number; out: number }> = [];
  for (let i = 29; i >= 0; i--) {
    const d = localDay(new Date(today.getTime() - i * day + 12 * 3_600_000), 0);
    days.push({ day: d, in: 0, out: 0 });
  }
  for (const r of daily) {
    const row = days.find((x) => x.day === r.d);
    if (!row) continue;
    if (r.dir === "IN") row.in += Number(r.n);
    else row.out += Number(r.n);
  }
  // heatmap[weekday 0=Sun][hour]
  const heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const r of hours) heatmap[Number(r.wd) - 1][Number(r.h)] = Number(r.n);

  const names = topCustomers.length
    ? await prisma.supportOrder.findMany({ where: { organizationId, phone: { in: topCustomers.map((c) => c.phone!) }, customerName: { not: null } }, select: { phone: true, customerName: true }, orderBy: { createdAt: "desc" } })
    : [];

  let team: Array<{ userId: string; name: string; replies: number; avgResponseMin: number | null }> = [];
  let aiAvgResponseMin: number | null = null;
  if (opts.includeTeam) {
    const msgs = await prisma.supportMessage.findMany({
      where: { organizationId, timestamp: { gte: since30 } },
      orderBy: [{ conversationId: "asc" }, { timestamp: "asc" }],
      take: 30000,
      select: { conversationId: true, direction: true, senderType: true, senderUserId: true, timestamp: true },
    });
    const stats = new Map<string, { replies: number; total: number; n: number }>();
    const ai = { total: 0, n: 0 };
    let conv = "";
    let waitingSince: number | null = null;
    for (const m of msgs) {
      if (m.conversationId !== conv) {
        conv = m.conversationId;
        waitingSince = null;
      }
      if (m.direction === "IN") {
        waitingSince ??= m.timestamp.getTime();
        continue;
      }
      const wait = waitingSince == null ? null : m.timestamp.getTime() - waitingSince;
      waitingSince = null;
      if (m.senderType === "AI") {
        if (wait != null) {
          ai.total += wait;
          ai.n++;
        }
      } else if (m.senderType === "STAFF" && m.senderUserId) {
        const s = stats.get(m.senderUserId) ?? { replies: 0, total: 0, n: 0 };
        s.replies++;
        if (wait != null) {
          s.total += wait;
          s.n++;
        }
        stats.set(m.senderUserId, s);
      }
    }
    aiAvgResponseMin = ai.n ? Math.round((ai.total / ai.n / 60000) * 10) / 10 : null;
    const users = stats.size ? await prisma.user.findMany({ where: { id: { in: [...stats.keys()] } }, select: { id: true, name: true, email: true } }) : [];
    team = [...stats.entries()]
      .map(([userId, s]) => ({ userId, name: users.find((u) => u.id === userId)?.name || users.find((u) => u.id === userId)?.email || "Team member", replies: s.replies, avgResponseMin: s.n ? Math.round((s.total / s.n / 60000) * 10) / 10 : null }))
      .sort((a, b) => b.replies - a.replies);
  }

  return {
    timezone,
    today: { orders: ordersToday._count._all, sales: Number(ordersToday._sum.total ?? 0), customers: customersToday.length },
    week: { inbound: count("CUSTOMER"), aiReplies, staffReplies, automationPct: aiReplies + staffReplies ? Math.round((aiReplies / (aiReplies + staffReplies)) * 100) : null },
    days,
    heatmap,
    topProducts: topItems.map((t) => ({ name: t.name, quantity: t._sum.quantity ?? 0, sales: Number(t._sum.lineTotal ?? 0) })),
    topCustomers: topCustomers.map((c) => ({ phone: c.phone!, name: names.find((n) => n.phone === c.phone)?.customerName ?? null, orders: c._count._all, total: Number(c._sum.total ?? 0) })),
    ai: { calls: usage._count._all, costUsd: Number(usage._sum.estimatedCostUsd ?? 0), tokens: (usage._sum.inputTokens ?? 0) + (usage._sum.outputTokens ?? 0), avgResponseMin: aiAvgResponseMin },
    team,
  };
}
