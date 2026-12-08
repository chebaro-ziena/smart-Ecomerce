import { queueAdminNotification } from "@/lib/queues/email.queue";
import { getLowStockProducts } from "@/lib/services/reports.service";
import type { JobHandler } from "@/workers/runtime";

export const lowStockReport: JobHandler<"inventory", "low-stock-report"> = async (_payload, context) => {
  const report = await getLowStockProducts();
  context.log.info("low-stock report", { threshold: report.threshold, lowStockCount: report.lowStockCount });
  if (report.lowStockCount === 0) return { lowStockCount: 0 };

  await queueAdminNotification(
    `Low-stock report: ${report.lowStockCount} product(s)`,
    report.products.map((product) => `${product.name} (${product.category?.name ?? "Uncategorized"}): ${product.stock} left`),
    `low-stock-report:${report.generatedAt.slice(0, 10)}`,
  );
  return { lowStockCount: report.lowStockCount };
};
