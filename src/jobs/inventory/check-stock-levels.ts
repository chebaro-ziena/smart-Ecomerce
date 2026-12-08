import { prisma } from "@/lib/prisma";
import { queueAdminNotification } from "@/lib/queues/email.queue";
import { LOW_STOCK_THRESHOLD } from "@/lib/services/reports.service";
import type { JobHandler } from "@/workers/runtime";

export type StockAlert = { productId: string; name: string; stock: number; level: "out_of_stock" | "low_stock" };

export const classifyStock = (products: { id: string; name: string; stock: number }[], threshold: number): StockAlert[] =>
  products.flatMap((product): StockAlert[] => {
    if (product.stock <= 0) return [{ productId: product.id, name: product.name, stock: product.stock, level: "out_of_stock" }];
    if (product.stock <= threshold) return [{ productId: product.id, name: product.name, stock: product.stock, level: "low_stock" }];
    return [];
  });

/** Runs after each paid order for the products it touched. One alert per product per level per day. */
export const checkStockLevels: JobHandler<"inventory", "check-stock-levels"> = async ({ productIds }) => {
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, published: true },
    select: { id: true, name: true, stock: true },
  });
  const alerts = classifyStock(products, LOW_STOCK_THRESHOLD());
  const day = new Date().toISOString().slice(0, 10);

  for (const alert of alerts) {
    const subject = alert.level === "out_of_stock" ? `Out of stock: ${alert.name}` : `Low stock: ${alert.name}`;
    await queueAdminNotification(subject, [`${alert.name} (${alert.productId}) has ${alert.stock} left.`], `${alert.level}:${alert.productId}:${day}`);
  }
  return { alerts: alerts.length };
};
