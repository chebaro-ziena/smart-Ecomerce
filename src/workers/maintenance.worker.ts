import { createQueueWorker } from "./runtime";
import { cleanupExpiredVerificationTokens } from "@/jobs/maintenance/cleanup-tokens";
import { expireUnpaidOrders } from "@/jobs/maintenance/expire-unpaid-orders";
import { dailySalesReport } from "@/jobs/maintenance/daily-sales-report";

export const createMaintenanceWorker = () =>
  createQueueWorker("maintenance", {
    "cleanup-expired-verification-tokens": cleanupExpiredVerificationTokens,
    "expire-unpaid-orders": expireUnpaidOrders,
    "daily-sales-report": dailySalesReport,
  });
