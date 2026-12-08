import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { DEFAULT_PROVIDER, getPaymentProvider, PAYMENT_WINDOW_MS } from "@/lib/payments";
import { simulateMockCheckout } from "@/lib/payments/mock.provider";
import { applyPaymentEvent, type ApplyHooks, type ApplyResult } from "@/lib/services/payment-events.service";

const isPrismaError = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

const toCheckoutResult = <T extends { provider: string; providerPaymentId: string | null }>(payment: T) => ({
  payment,
  checkoutUrl: payment.providerPaymentId ? getPaymentProvider(payment.provider).checkoutUrlFor(payment.providerPaymentId) : null,
});

export async function createPayment(userId: string, orderId: string, idempotencyKey?: string) {
  // Replay: same key → same payment, no new provider session.
  if (idempotencyKey) {
    const existing = await prisma.payment.findUnique({
      where: { idempotencyKey },
      include: { order: { select: { userId: true } } },
    });

    if (existing) {
      if (existing.order.userId !== userId || existing.orderId !== orderId) {
        throw new Error("IDEMPOTENCY_KEY_REUSED");
      }
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { order: _order, ...payment } = existing;
      return toCheckoutResult(payment);
    }
  }

  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: {
      payments: { where: { status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 1 },
      _count: { select: { payments: true } },
    },
  });

  if (!order) throw new Error("ORDER_NOT_FOUND");
  if (order.status !== "PENDING") throw new Error("ORDER_NOT_PENDING");
  if (order.total <= 0) throw new Error("INVALID_ORDER_TOTAL");

  // Reuse the open payment instead of opening a second provider session.
  if (order.payments[0]) return toCheckoutResult(order.payments[0]);

  const provider = getPaymentProvider(DEFAULT_PROVIDER);
  // Deterministic per attempt: a crashed-and-retried request reuses the same
  // provider session; a new attempt after a failed payment gets a new one.
  const providerIdempotencyKey = `order-${order.id}-attempt-${order._count.payments + 1}`;

  const session = await provider.createSession({
    orderId: order.id,
    amount: order.total,
    currency: "USD",
    customerEmail: order.email ?? "",
    idempotencyKey: providerIdempotencyKey,
  });

  try {
    const payment = await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: session.provider,
        providerPaymentId: session.providerPaymentId,
        amount: order.total,
        currency: "USD",
        status: "PENDING",
        idempotencyKey,
        expiresAt: new Date(Date.now() + PAYMENT_WINDOW_MS),
      },
    });
    return { payment, checkoutUrl: session.checkoutUrl };
  } catch (error) {
    // A concurrent request won the race (same idempotency key, or the
    // one-PENDING-payment-per-order index). Return its payment instead.
    if (!isPrismaError(error, "P2002")) throw error;

    const winner = await prisma.payment.findFirst({ where: { orderId: order.id, status: "PENDING" } });
    if (!winner) throw error;
    return toCheckoutResult(winner);
  }
}

/** Entry point for provider webhooks: verify first, then apply. */
export async function handleProviderWebhook(providerName: string, rawBody: string, headers: Headers, hooks: ApplyHooks = {}) {
  const event = getPaymentProvider(providerName).verifyWebhook(rawBody, headers);
  return applyPaymentEvent(event, "webhook", hooks);
}

const redirectFor = (payment: { id: string; orderId: string; status: string; providerPaymentId: string }) => {
  if (payment.status === "SUCCEEDED") return `/payment/success/${payment.orderId}`;
  if (payment.status === "PENDING") return `/payment/mock/${payment.providerPaymentId}`;
  return `/payment/failed/${payment.id}`;
};

/**
 * Plays the provider's hosted-checkout role in development. The merchant
 * state only changes through the signed webhook this produces; the redirect
 * reflects the status stored in PostgreSQL, never the requested action.
 */
export async function completeMockCheckout(
  userId: string,
  paymentId: string,
  action: "success" | "failure",
  hooks: ApplyHooks = {},
): Promise<{ redirectUrl: string; result: ApplyResult | null }> {
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, provider: "mock", order: { userId } },
    select: { id: true, providerPaymentId: true },
  });
  if (!payment?.providerPaymentId) throw new Error("PAYMENT_NOT_FOUND");

  const webhook = await simulateMockCheckout(payment.providerPaymentId, action);
  const result = webhook ? await handleProviderWebhook("mock", webhook.rawBody, webhook.headers, hooks) : null;

  const current = await prisma.payment.findUniqueOrThrow({
    where: { id: payment.id },
    select: { id: true, orderId: true, status: true },
  });
  return { redirectUrl: redirectFor({ ...current, providerPaymentId: payment.providerPaymentId }), result };
}
