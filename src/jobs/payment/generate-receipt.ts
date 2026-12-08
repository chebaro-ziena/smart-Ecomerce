import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { queuePaymentConfirmationEmail } from "@/lib/queues/email.queue";
import { PermanentJobError } from "@/jobs/errors";
import type { JobHandler } from "@/workers/runtime";

/** Deterministic, so a retried job can never mint a second number. */
export const receiptNumberFor = (paymentId: string, paidAt: Date) =>
  `R-${paidAt.toISOString().slice(0, 10).replaceAll("-", "")}-${paymentId.slice(-10).toUpperCase()}`;

export const generateReceipt: JobHandler<"payment", "generate-receipt"> = async ({ paymentId }, context) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      status: true,
      amount: true,
      currency: true,
      provider: true,
      updatedAt: true,
      receipt: { select: { number: true } },
      order: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          items: { select: { quantity: true, price: true, product: { select: { name: true } } } },
        },
      },
    },
  });
  if (!payment) throw new PermanentJobError("PAYMENT_NOT_FOUND");
  if (payment.status !== "SUCCEEDED") throw new PermanentJobError("PAYMENT_NOT_SUCCEEDED");

  let receiptNumber = payment.receipt?.number;
  if (!receiptNumber) {
    receiptNumber = receiptNumberFor(paymentId, payment.updatedAt);
    // Snapshot holds what the customer bought and paid; never card data.
    const snapshot = {
      orderId: payment.order.id,
      customerName: [payment.order.firstName, payment.order.lastName].filter(Boolean).join(" ") || null,
      amount: payment.amount,
      currency: payment.currency,
      provider: payment.provider,
      paidAt: payment.updatedAt.toISOString(),
      lines: payment.order.items.map((item) => ({ name: item.product.name, quantity: item.quantity, unitPrice: item.price })),
    } satisfies Prisma.InputJsonObject;

    try {
      await prisma.receipt.create({ data: { paymentId, number: receiptNumber, snapshot } });
    } catch (error) {
      const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      if (!duplicate) throw error;
      context.log.info("receipt already exists");
    }
  }

  await queuePaymentConfirmationEmail(paymentId);
  return { receiptNumber };
};
