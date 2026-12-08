import { createQueueWorker } from "./runtime";
import { checkStockLevels } from "@/jobs/inventory/check-stock-levels";
import { lowStockReport } from "@/jobs/inventory/low-stock-report";
import { inventoryConsistencyCheck } from "@/jobs/inventory/consistency-check";

export const createInventoryWorker = () =>
  createQueueWorker("inventory", {
    "check-stock-levels": checkStockLevels,
    "low-stock-report": lowStockReport,
    "inventory-consistency-check": inventoryConsistencyCheck,
  });
