import { prisma } from "@/lib/prisma";
import { queueAdminNotification } from "@/lib/queues/email.queue";
import type { JobHandler } from "@/workers/runtime";

export type ConsistencyIssue = { kind: string; detail: string };

/**
 * Cross-checks the inventory ledger against orders. Detection only: fixing
 * stock automatically could hide the bug that caused the drift.
 */
export const findInventoryIssues = async (): Promise<ConsistencyIssue[]> => {
  const [negativeStock, paidWithoutSale, saleOnUnpaid, ledgerMismatch] = await Promise.all([
    prisma.product.findMany({ where: { stock: { lt: 0 } }, select: { id: true, stock: true } }),
    // Orders fulfilled by the webhook flow (they have a payment event) must have a SALE movement.
    prisma.order.findMany({
      where: {
        status: { in: ["PAID", "SHIPPED", "DELIVERED"] },
        inventoryMovements: { none: { reason: "SALE" } },
        payments: { some: { status: "SUCCEEDED", events: { some: { toStatus: "SUCCEEDED" } } } },
      },
      select: { id: true },
      take: 100,
    }),
    prisma.order.findMany({
      where: { status: { in: ["PENDING", "EXPIRED", "CANCELLED"] }, inventoryMovements: { some: { reason: "SALE" } } },
      select: { id: true, status: true },
      take: 100,
    }),
    // Each SALE movement must equal the ordered quantity for that line.
    prisma.$queryRaw<{ orderId: string; productId: string }[]>`
      SELECT m."orderId", m."productId"
      FROM "InventoryMovement" m
      JOIN "OrderItem" i ON i."orderId" = m."orderId" AND i."productId" = m."productId"
      WHERE m.reason = 'SALE' AND -m.delta <> i.quantity
      LIMIT 100`,
  ]);

  return [
    ...negativeStock.map((product) => ({ kind: "negative_stock", detail: `Product ${product.id} has stock ${product.stock}` })),
    ...paidWithoutSale.map((order) => ({ kind: "paid_without_deduction", detail: `Order ${order.id} is paid but stock was never deducted` })),
    ...saleOnUnpaid.map((order) => ({ kind: "deduction_on_unpaid_order", detail: `Order ${order.id} (${order.status}) has a stock deduction` })),
    ...ledgerMismatch.map((row) => ({ kind: "quantity_mismatch", detail: `Order ${row.orderId} product ${row.productId}: deduction differs from quantity` })),
  ];
};

export const inventoryConsistencyCheck: JobHandler<"inventory", "inventory-consistency-check"> = async (_payload, context) => {
  const issues = await findInventoryIssues();
  context.log[issues.length ? "warn" : "info"]("inventory consistency check", { issues: issues.length });
  if (issues.length) {
    await queueAdminNotification(
      `Inventory consistency: ${issues.length} issue(s)`,
      issues.map((issue) => `[${issue.kind}] ${issue.detail}`),
      `inventory-consistency:${new Date().toISOString().slice(0, 10)}`,
    );
  }
  return { issues: issues.length };
};
