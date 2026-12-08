import { prisma } from "@/lib/prisma";
import { queueOrderConfirmationEmail, queueAdminNotification } from "@/lib/queues/email.queue";
import { queueReceiptGeneration } from "@/lib/queues/payment.queue";
import { queueStockLevelCheck } from "@/lib/queues/inventory.queue";
import { PermanentJobError } from "@/jobs/errors";
import type { JobHandler } from "@/workers/runtime";

const LARGE_ORDER_THRESHOLD = () => Number(process.env.ADMIN_LARGE_ORDER_THRESHOLD ?? "1000");

/**
 * Fan-out after a verified successful payment. Every child job has a
 * deterministic jobId, so re-running this handler is harmless.
 */
export const handlePaymentSucceeded: JobHandler<"payment", "handle-payment-succeeded"> = async ({ paymentId }, context) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      status: true,
      amount: true,
      currency: true,
      order: { select: { id: true, status: true, items: { select: { productId: true } } } },
    },
  });
  if (!payment) throw new PermanentJobError("PAYMENT_NOT_FOUND");
  if (payment.status !== "SUCCEEDED") throw new PermanentJobError("PAYMENT_NOT_SUCCEEDED");

  await queueReceiptGeneration(paymentId);

  const { order } = payment;
  if (order.status !== "PAID") {
    // Money captured but the order could not be fulfilled (e.g. stock ran out).
    context.log.warn("payment succeeded but order needs attention", { orderId: order.id, orderStatus: order.status });
    await queueAdminNotification(
      "Payment captured but order not fulfilled",
      [
        `Payment ${paymentId} succeeded (${payment.amount} ${payment.currency}).`,
        `Order ${order.id} is ${order.status}. Restock or refund manually.`,
      ],
      `needs-attention:${paymentId}`,
    );
    return { fulfilled: false };
  }

  await queueOrderConfirmationEmail(order.id);
  const productIds = [...new Set(order.items.map((item) => item.productId))];
  if (productIds.length) await queueStockLevelCheck(productIds, `order:${order.id}`);

  if (payment.amount >= LARGE_ORDER_THRESHOLD()) {
    await queueAdminNotification(
      "Large order paid",
      [`Order ${order.id} paid: ${payment.amount} ${payment.currency}.`],
      `large-order:${order.id}`,
    );
  }
  return { fulfilled: true };
};
