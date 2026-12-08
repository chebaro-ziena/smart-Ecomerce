import { OrderStatus, PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const LOW_STOCK_THRESHOLD = () => Number(process.env.LOW_STOCK_THRESHOLD ?? "5");

/** Sales for the previous UTC day, counted once per order, grouped by currency. */
export async function getDailySalesSummary(now = new Date()) {
  const end = new Date(now);
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 1);

  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: start, lt: end },
      status: { in: [OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED] },
      payments: { some: { status: PaymentStatus.SUCCEEDED } },
    },
    select: {
      total: true,
      payments: { where: { status: PaymentStatus.SUCCEEDED }, select: { currency: true }, take: 1 },
    },
  });

  const totalsByCurrency: Record<string, { orders: number; revenue: number }> = {};
  for (const order of orders) {
    const currency = order.payments[0]?.currency ?? "USD";
    const totals = (totalsByCurrency[currency] ??= { orders: 0, revenue: 0 });
    totals.orders += 1;
    totals.revenue += order.total;
  }
  for (const totals of Object.values(totalsByCurrency)) totals.revenue = Number(totals.revenue.toFixed(2));

  return {
    period: { start: start.toISOString(), end: end.toISOString(), timezone: "UTC" },
    orderCount: orders.length,
    totalsByCurrency,
    generatedAt: new Date().toISOString(),
  };
}

export async function getLowStockProducts(threshold = LOW_STOCK_THRESHOLD()) {
  const products = await prisma.product.findMany({
    where: { published: true, stock: { lte: threshold } },
    select: { id: true, name: true, stock: true, category: { select: { name: true } } },
    orderBy: { stock: "asc" },
  });
  return { threshold, lowStockCount: products.length, products, generatedAt: new Date().toISOString() };
}
