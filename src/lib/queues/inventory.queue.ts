import { enqueue } from "./producer";

export const queueStockLevelCheck = (productIds: string[], sourceKey: string) =>
  enqueue("inventory", "check-stock-levels", { productIds }, { jobId: `stock-check:${sourceKey}` });
