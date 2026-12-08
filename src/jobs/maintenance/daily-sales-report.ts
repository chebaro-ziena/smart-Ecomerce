import { queueAdminNotification } from "@/lib/queues/email.queue";
import { getDailySalesSummary } from "@/lib/services/reports.service";
import type { JobHandler } from "@/workers/runtime";

export const dailySalesReport: JobHandler<"maintenance", "daily-sales-report"> = async (_payload, context) => {
  const summary = await getDailySalesSummary();
  context.log.info("daily sales summary", { orderCount: summary.orderCount });

  const lines = [
    `Period: ${summary.period.start} to ${summary.period.end} (UTC)`,
    `Paid orders: ${summary.orderCount}`,
    ...Object.entries(summary.totalsByCurrency).map(([currency, totals]) => `${currency}: ${totals.orders} orders, revenue ${totals.revenue.toFixed(2)}`),
  ];
  await queueAdminNotification(`Daily sales: ${summary.period.start.slice(0, 10)}`, lines, `daily-sales:${summary.period.start.slice(0, 10)}`);
  return { orderCount: summary.orderCount };
};
