import { Prisma, type PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { queuePaymentSucceeded } from "@/lib/queues/payment.queue";
import { captureError, log } from "@/lib/observability/log";
import type { PaymentEventType, VerifiedPaymentEvent } from "@/lib/payments/types";

export type EventSource = "webhook" | "reconciliation";

export type ApplyOutcome =
  | "applied"
  | "applied_needs_attention"
  | "duplicate"
  | "ignored_stale"
  | "ignored_unknown_payment"
  | "rejected_amount_mismatch";

export type ApplyResult = { outcome: ApplyOutcome; paymentId: string | null; status: PaymentStatus | null };

const TARGET_STATUS: Record<PaymentEventType, PaymentStatus> = {
  "payment.succeeded": "SUCCEEDED",
  "payment.failed": "FAILED",
  "payment.expired": "EXPIRED",
};

/**
 * Forward-only state machine. SUCCEEDED and REFUNDED are terminal, so late or
 * replayed failure/expiry events can never undo a captured payment. A success
 * that arrives after FAILED/EXPIRED is honoured: the provider captured money.
 */
const ALLOWED_FROM: Record<PaymentStatus, readonly PaymentStatus[]> = {
  SUCCEEDED: ["PENDING", "FAILED", "EXPIRED"],
  FAILED: ["PENDING"],
  EXPIRED: ["PENDING"],
  PENDING: [],
  REFUNDED: [],
};

export const decideTransition = (current: PaymentStatus, eventType: PaymentEventType) => {
  const target = TARGET_STATUS[eventType];
  return { target, apply: ALLOWED_FROM[target].includes(current) };
};

const toCents = (amount: number) => Math.round(amount * 100);

export const amountsMatch = (
  payment: { amount: number; currency: string },
  event: { amount: number; currency: string },
) => toCents(payment.amount) === toCents(event.amount) && payment.currency.toUpperCase() === event.currency.toUpperCase();

type FulfilResult = "fulfilled" | "already_fulfilled" | "needs_attention";

/**
 * Deducts stock and marks the order PAID, inside the caller's transaction.
 * Row locks on the order and products serialise concurrent fulfilments; the
 * SALE movement check (backed by a unique index) makes deduction happen once.
 */
const fulfilOrder = async (tx: Prisma.TransactionClient, orderId: string): Promise<FulfilResult> => {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });

  if (order.status === "PAID" || order.status === "SHIPPED" || order.status === "DELIVERED") return "already_fulfilled";
  if (order.status !== "PENDING" && order.status !== "EXPIRED") return "needs_attention";
  if (order.items.length === 0) return "needs_attention";

  const alreadyDeducted = await tx.inventoryMovement.count({ where: { orderId, reason: "SALE" } });
  if (alreadyDeducted === 0) {
    const productIds = order.items.map((item) => item.productId);
    const locked = await tx.$queryRaw<{ id: string; stock: number }[]>`
      SELECT id, stock FROM "Product" WHERE id IN (${Prisma.join(productIds)}) ORDER BY id FOR UPDATE`;
    const stockById = new Map(locked.map((product) => [product.id, product.stock]));

    // Paid but cannot ship: keep the money recorded, leave the order for a human.
    const insufficient = order.items.some((item) => (stockById.get(item.productId) ?? 0) < item.quantity);
    if (insufficient) return "needs_attention";

    for (const item of order.items) {
      await tx.product.update({ where: { id: item.productId }, data: { stock: { decrement: item.quantity } } });
    }
    await tx.inventoryMovement.createMany({
      data: order.items.map((item) => ({ productId: item.productId, orderId, reason: "SALE" as const, delta: -item.quantity })),
    });
  }

  await tx.order.update({ where: { id: orderId }, data: { status: "PAID" } });
  return "fulfilled";
};

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * Applies one verified provider event. Idempotent: the (provider, eventId)
 * unique index means a redelivered event is recorded at most once, and the
 * event row commits atomically with the state change it caused.
 */
export type ApplyHooks = {
  /** Next.js callers pass invalidateCatalog; workers cannot import next/cache. */
  onStockChanged?: () => void;
};

export const applyPaymentEvent = async (
  event: VerifiedPaymentEvent,
  source: EventSource,
  hooks: ApplyHooks = {},
): Promise<ApplyResult> => {
  const eventLog = log.child({ provider: event.provider, eventId: event.eventId, eventType: event.type, source });

  const seen = await prisma.paymentEvent.findUnique({
    where: { provider_providerEventId: { provider: event.provider, providerEventId: event.eventId } },
    select: { paymentId: true },
  });
  if (seen) {
    eventLog.info("duplicate payment event ignored");
    return { outcome: "duplicate", paymentId: seen.paymentId, status: null };
  }

  let result: ApplyResult;
  try {
    result = await prisma.$transaction(
      async (tx) => {
        const found = await tx.payment.findFirst({
          where: { provider: event.provider, providerPaymentId: event.providerPaymentId },
          select: { id: true },
        });
        // Not recorded, so a provider retry can still succeed once our row exists;
        // reconciliation is the backstop.
        if (!found) return { outcome: "ignored_unknown_payment" as const, paymentId: null, status: null };

        await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${found.id} FOR UPDATE`;
        const payment = await tx.payment.findUniqueOrThrow({ where: { id: found.id } });

        const record = (outcome: ApplyOutcome, toStatus: PaymentStatus | null) =>
          tx.paymentEvent.create({
            data: {
              paymentId: payment.id,
              provider: event.provider,
              providerEventId: event.eventId,
              type: event.type,
              source,
              fromStatus: payment.status,
              toStatus,
              outcome,
              payloadHash: event.payloadHash,
              processedAt: new Date(),
            },
          });

        if (!amountsMatch(payment, event)) {
          await record("rejected_amount_mismatch", null);
          return { outcome: "rejected_amount_mismatch" as const, paymentId: payment.id, status: payment.status };
        }

        const decision = decideTransition(payment.status, event.type);
        if (!decision.apply) {
          await record("ignored_stale", null);
          return { outcome: "ignored_stale" as const, paymentId: payment.id, status: payment.status };
        }

        await tx.payment.update({ where: { id: payment.id }, data: { status: decision.target, lastCheckedAt: new Date() } });

        let outcome: ApplyOutcome = "applied";
        if (decision.target === "SUCCEEDED" && (await fulfilOrder(tx, payment.orderId)) === "needs_attention") {
          outcome = "applied_needs_attention";
        }

        await record(outcome, decision.target);
        return { outcome, paymentId: payment.id, status: decision.target };
      },
      { timeout: 15_000 },
    );
  } catch (error) {
    // A concurrent delivery of the same event committed first.
    if (isUniqueViolation(error)) return { outcome: "duplicate", paymentId: null, status: null };
    throw error;
  }

  eventLog.info("payment event processed", { outcome: result.outcome, paymentId: result.paymentId, status: result.status });

  if (result.outcome === "rejected_amount_mismatch") {
    captureError(new Error("payment amount mismatch"), {
      tags: { feature: "payments", operation: "apply-event" },
      extra: { paymentId: result.paymentId, eventId: event.eventId },
    });
  }

  const succeeded = result.status === "SUCCEEDED" && (result.outcome === "applied" || result.outcome === "applied_needs_attention");
  if (succeeded && result.paymentId) {
    hooks.onStockChanged?.();
    try {
      await queuePaymentSucceeded(result.paymentId);
    } catch (error) {
      // The DB is already correct; reconciliation re-enqueues missed follow-ups.
      eventLog.error("failed to enqueue post-payment jobs", { paymentId: result.paymentId, error });
      captureError(error, { tags: { feature: "payments", operation: "enqueue-post-payment" } });
    }
  }

  return result;
};
