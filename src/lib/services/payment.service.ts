import { Prisma } from "@prisma/client";
import { invalidateCatalog } from "@/lib/services/catalog.cache";

import { prisma } from "@/lib/prisma";
import { createMockPayment } from "@/lib/payments/mock.provider";
import { reserveOrderStock } from "@/lib/services/order.service";

const isPrismaError = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === code;

const toCheckoutResult = <T extends { providerPaymentId: string | null }>(
  payment: T,
) => ({
  payment,
  checkoutUrl: `/payment/mock/${payment.providerPaymentId}`,
});

export async function createPayment(
  userId: string,
  orderId: string,
  idempotencyKey?: string,
) {
  // Replay: same key → same payment, no new charge.
  if (idempotencyKey) {
    const existing = await prisma.payment.findUnique({
      where: { idempotencyKey },
      include: { order: { select: { userId: true } } },
    });

    if (existing) {
      if (
        existing.order.userId !== userId ||
        existing.orderId !== orderId
      ) {
        throw new Error("IDEMPOTENCY_KEY_REUSED");
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { order: _order, ...payment } = existing;
      return toCheckoutResult(payment);
    }
  }

  const order = await prisma.order.findFirst({
    where: {
      id: orderId,
      userId,
    },
    include: {
      payments: {
        where: {
          status: "PENDING",
        },
        orderBy: {
          createdAt: "desc",
        },
        take: 1,
      },
    },
  });

  if (!order) {
    throw new Error("ORDER_NOT_FOUND");
  }

  if (order.status !== "PENDING") {
    throw new Error("ORDER_NOT_PENDING");
  }

  if (order.total <= 0) {
    throw new Error("INVALID_ORDER_TOTAL");
  }

  // Reuse existing pending payment
  if (order.payments.length > 0) {
    return toCheckoutResult(order.payments[0]);
  }

  const providerPayment = await createMockPayment({
    orderId: order.id,
    amount: order.total,
    currency: "USD",
    customerEmail: order.email ?? "",
  });

  try {
    const payment = await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: providerPayment.provider,
        providerPaymentId: providerPayment.providerPaymentId,
        amount: order.total,
        currency: "USD",
        status: "PENDING",
        idempotencyKey,
      },
    });

    return {
      payment,
      checkoutUrl: providerPayment.checkoutUrl,
    };
  } catch (error) {
    // A concurrent request won the race (same idempotency key, or the
    // one-PENDING-payment-per-order index). Return its payment instead.
    if (!isPrismaError(error, "P2002")) throw error;

    const winner = await prisma.payment.findFirst({
      where: { orderId: order.id, status: "PENDING" },
    });

    if (!winner) throw error;

    return toCheckoutResult(winner);
  }
}

export async function completeMockPayment(
  userId: string,
  paymentId: string,
  action: "success" | "failure",
) {
  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,
      order: {
        userId,
      },
    },
    include: {
      order: true,
    },
  });

  if (!payment) {
    throw new Error("PAYMENT_NOT_FOUND");
  }

  // Replay of an already-processed request: return the same outcome
  // instead of processing it again.
  if (payment.status === "SUCCEEDED" && action === "success") {
    return {
      payment,
      order: payment.order,
      redirectUrl: `/payment/success/${payment.orderId}`,
    };
  }

  if (payment.status === "FAILED" && action === "failure") {
    return {
      payment,
      order: payment.order,
      redirectUrl: `/payment/failed/${payment.id}`,
    };
  }

  if (payment.status !== "PENDING") {
    throw new Error("PAYMENT_ALREADY_COMPLETED");
  }

  // Simulate failed payment
  if (action === "failure") {
    // Conditional update: only one concurrent request can flip PENDING.
    const { count } = await prisma.payment.updateMany({
      where: {
        id: payment.id,
        status: "PENDING",
      },
      data: {
        status: "FAILED",
      },
    });

    if (count === 0) {
      throw new Error("PAYMENT_ALREADY_COMPLETED");
    }

    const failedPayment = await prisma.payment.findUnique({
      where: { id: payment.id },
    });

    return {
      payment: failedPayment,
      order: payment.order,
      redirectUrl: `/payment/failed/${payment.id}`,
    };
  }

  // SUCCESS:
  // Payment + stock + order are handled atomically.
  try {
    const updatedOrder = await reserveOrderStock(
      payment.orderId,
      payment.id,
    );

    // Stock changed: shoppers must not see stale availability.
    invalidateCatalog();

    const updatedPayment = await prisma.payment.findUnique({
      where: {
        id: payment.id,
      },
    });

    return {
      payment: updatedPayment,
      order: updatedOrder,
      redirectUrl: `/payment/success/${payment.orderId}`,
    };
  } catch (error) {
    // Lost a race with a concurrent identical request: the conditional
    // `status: "PENDING"` update matched nothing (P2025), or the other
    // request committed first. Return the winner's result.
    const lostRace =
      isPrismaError(error, "P2025") ||
      (error instanceof Error &&
        error.message === "PAYMENT_ALREADY_COMPLETED");

    if (!lostRace) throw error;

    const current = await prisma.payment.findUnique({
      where: { id: payment.id },
      include: { order: true },
    });

    if (current?.status !== "SUCCEEDED") {
      throw new Error("PAYMENT_ALREADY_COMPLETED");
    }

    const { order, ...currentPayment } = current;

    return {
      payment: currentPayment,
      order,
      redirectUrl: `/payment/success/${payment.orderId}`,
    };
  }
}
