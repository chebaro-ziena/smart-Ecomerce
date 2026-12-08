import { prisma } from "@/lib/prisma";
import { getEmailProvider } from "@/lib/email";
import { paymentConfirmationEmail } from "@/lib/email/templates";
import { PermanentJobError } from "@/jobs/errors";
import type { JobHandler } from "@/workers/runtime";
import { deliver } from "./deliver";

export const sendPaymentConfirmation: JobHandler<"email", "send-payment-confirmation"> = async ({ paymentId }, context) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      status: true,
      amount: true,
      currency: true,
      confirmationEmailSentAt: true,
      receipt: { select: { number: true } },
      order: { select: { email: true, user: { select: { email: true } } } },
    },
  });
  if (!payment) throw new PermanentJobError("PAYMENT_NOT_FOUND");
  if (payment.status !== "SUCCEEDED") throw new PermanentJobError("PAYMENT_NOT_SUCCEEDED");
  if (payment.confirmationEmailSentAt) {
    context.log.info("payment confirmation already sent; skipping");
    return { skipped: "already_sent" };
  }

  const result = await deliver(
    getEmailProvider(),
    paymentConfirmationEmail(payment.order.email ?? payment.order.user.email, {
      amount: payment.amount,
      currency: payment.currency,
      receiptNumber: payment.receipt?.number ?? null,
    }),
  );

  await prisma.payment.updateMany({
    where: { id: paymentId, confirmationEmailSentAt: null },
    data: { confirmationEmailSentAt: new Date() },
  });
  return result;
};
