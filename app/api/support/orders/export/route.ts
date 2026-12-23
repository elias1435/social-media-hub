import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportAccess, SUPPORT_PERMISSIONS } from "@/lib/support/permissions";
import { forbidden } from "@/lib/support/http";
import { orderWhere } from "@/lib/support/order-query";
import { csvCell } from "@/lib/support/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: CSV of the orders matching the same filters as the list (max 5000 rows).
export async function GET(req: NextRequest) {
  const access = await getSupportAccess(SUPPORT_PERMISSIONS.leadsManage);
  if (!access) return forbidden();
  const timezone = (await prisma.organizationSetting.findUnique({ where: { organizationId: access.organizationId }, select: { timezone: true } }))?.timezone || "Asia/Dhaka";
  const rows = await prisma.supportOrder.findMany({ where: orderWhere(access.organizationId, req.nextUrl.searchParams, timezone), include: { items: true }, orderBy: { createdAt: "desc" }, take: 5000 });
  const header = ["Reference", "Created", "Status", "Channel", "Customer", "Phone", "Address", "Items", "Subtotal", "Delivery charge", "Total", "Created by", "Note"];
  const when = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d).replace(",", "");
  const lines = rows.map((o) =>
    [o.ref, when(o.createdAt), o.status, o.channel ?? "", o.customerName ?? "", o.phone ?? "", o.address ?? "", o.items.map((i) => `${i.name} x${i.quantity}`).join("; "), Number(o.subtotal), Number(o.deliveryCharge), Number(o.total), o.createdBy, o.note ?? ""]
      .map(csvCell)
      .join(","),
  );
  await prisma.activityLog.create({ data: { organizationId: access.organizationId, actorUserId: access.userId, action: "SUPPORT_ORDERS_EXPORTED", entityType: "SupportOrder", entityId: access.organizationId, details: { rows: rows.length } } }).catch(() => null);
  return new Response("\uFEFF" + [header.map(csvCell).join(","), ...lines].join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
