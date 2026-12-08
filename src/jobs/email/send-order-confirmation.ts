import { prisma } from "@/lib/prisma";
import { appUrl, getEmailProvider } from "@/lib/email";
import { orderConfirmationEmail } from "@/lib/email/templates";
import { PermanentJobError } from "@/jobs/errors";
import type { JobHandler } from "@/workers/runtime";
import { deliver } from "./deliver";

export const sendOrderConfirmation: JobHandler<"email", "send-order-confirmation"> = async ({ orderId }, context) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      total: true,
      email: true,
      confirmationEmailSentAt: true,
      user: { select: { email: true } },
      items: { select: { quantity: true, price: true, product: { select: { name: true } } } },
      payments: { where: { status: "SUCCEEDED" }, select: { currency: true }, take: 1 },
    },
  });
  if (!order) throw new PermanentJobError("ORDER_NOT_FOUND");
  if (order.status !== "PAID") throw new PermanentJobError("ORDER_NOT_PAID");
  if (order.confirmationEmailSentAt) {
    context.log.info("order confirmation already sent; skipping");
    return { skipped: "already_sent" };
  }

  const message = orderConfirmationEmail(
    order.email ?? order.user.email,
    {
      id: order.id,
      total: order.total,
      currency: order.payments[0]?.currency ?? "USD",
      lines: order.items.map((item) => ({ name: item.product.name, quantity: item.quantity, price: item.price })),
    },
    `${appUrl()}/payment/success/${order.id}`,
  );
  const result = await deliver(getEmailProvider(), message);

  await prisma.order.updateMany({
    where: { id: order.id, confirmationEmailSentAt: null },
    data: { confirmationEmailSentAt: new Date() },
  });
  return result;
};
