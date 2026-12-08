import { prisma } from "@/lib/prisma";
import type { JobHandler } from "@/workers/runtime";

const ORDER_TTL_MS = () => Number(process.env.UNPAID_ORDER_EXPIRY_HOURS ?? "24") * 60 * 60 * 1000;

/**
 * Expires orders whose checkout definitively failed. Deliberately narrow:
 * - orders that never reached payment are carts, so they are left alone;
 * - any PENDING payment means the outcome is uncertain, so reconciliation
 *   must resolve it first; nothing is expired on uncertainty;
 * - any SUCCEEDED payment means money was taken.
 * No stock is released because stock is only deducted on successful payment.
 */
export const expireUnpaidOrders: JobHandler<"maintenance", "expire-unpaid-orders"> = async (_payload, context) => {
  const cutoff = new Date(Date.now() - ORDER_TTL_MS());
  const { count } = await prisma.order.updateMany({
    where: {
      status: "PENDING",
      updatedAt: { lt: cutoff },
      payments: { some: {}, none: { status: { in: ["PENDING", "SUCCEEDED", "REFUNDED"] } } },
    },
    data: { status: "EXPIRED" },
  });
  context.log.info("unpaid orders expired", { count });
  return { expired: count };
};
