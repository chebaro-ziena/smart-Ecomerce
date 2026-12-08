import { prisma } from "@/lib/prisma";
import { enqueue } from "@/lib/queues/producer";
import { queuePaymentSucceeded } from "@/lib/queues/payment.queue";
import { queueAdminNotification } from "@/lib/queues/email.queue";
import type { JobHandler } from "@/workers/runtime";

const BATCH = 200;
const MINUTE = 60_000;
const RECHECK_AFTER_MS = 10 * MINUTE;
const FOLLOW_UP_GRACE_MS = 15 * MINUTE;
const LOOKBACK_MS = 3 * 24 * 60 * MINUTE;

/** Pending payments past their window: ask the provider (one job each). */
const queueStalePendingChecks = async (now: Date) => {
  const stale = await prisma.payment.findMany({
    where: {
      status: "PENDING",
      expiresAt: { lt: now },
      OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(now.getTime() - RECHECK_AFTER_MS) } }],
    },
    select: { id: true },
    orderBy: { expiresAt: "asc" },
    take: BATCH,
  });
  // Time bucket in the job id: at most one check per payment per window.
  const bucket = Math.floor(now.getTime() / RECHECK_AFTER_MS);
  for (const { id } of stale) {
    await enqueue("payment", "reconcile-payment", { paymentId: id }, { jobId: `reconcile:${id}:${bucket}` });
  }
  return stale.length;
};

/** Outbox backstop: succeeded payments whose follow-up jobs were never enqueued. */
const requeueMissedFollowUps = async (now: Date) => {
  const missed = await prisma.payment.findMany({
    where: {
      status: "SUCCEEDED",
      confirmationEmailSentAt: null,
      updatedAt: { lt: new Date(now.getTime() - FOLLOW_UP_GRACE_MS), gt: new Date(now.getTime() - LOOKBACK_MS) },
    },
    select: { id: true },
    take: BATCH,
  });
  for (const { id } of missed) await queuePaymentSucceeded(id);
  return missed.length;
};

const findInconsistencies = async (now: Date) => {
  const since = new Date(now.getTime() - LOOKBACK_MS);
  const [paidWithoutPayment, paymentWithoutOrder] = await Promise.all([
    prisma.order.findMany({
      where: { status: { in: ["PAID", "SHIPPED", "DELIVERED"] }, updatedAt: { gt: since }, payments: { none: { status: "SUCCEEDED" } } },
      select: { id: true },
      take: 50,
    }),
    prisma.payment.findMany({
      where: { status: "SUCCEEDED", updatedAt: { gt: since }, order: { status: { in: ["PENDING", "EXPIRED", "CANCELLED"] } } },
      select: { id: true, orderId: true },
      take: 50,
    }),
  ]);
  return { paidWithoutPayment, paymentWithoutOrder };
};

export const reconcilePendingPayments: JobHandler<"payment", "reconcile-pending-payments"> = async (_payload, context) => {
  const now = new Date();
  const stalePendingQueued = await queueStalePendingChecks(now);
  const followUpsRequeued = await requeueMissedFollowUps(now);
  const { paidWithoutPayment, paymentWithoutOrder } = await findInconsistencies(now);

  const summary = {
    stalePendingQueued,
    followUpsRequeued,
    paidOrdersWithoutPayment: paidWithoutPayment.length,
    succeededPaymentsWithUnpaidOrder: paymentWithoutOrder.length,
  };
  context.log.info("payment reconciliation sweep", summary);

  if (paidWithoutPayment.length || paymentWithoutOrder.length) {
    await queueAdminNotification(
      "Payment / order inconsistencies detected",
      [
        ...paidWithoutPayment.map((order) => `Order ${order.id} is paid but has no succeeded payment.`),
        ...paymentWithoutOrder.map((payment) => `Payment ${payment.id} succeeded but order ${payment.orderId} is not paid.`),
      ],
      `inconsistency:${now.toISOString().slice(0, 10)}`,
    );
  }
  return summary;
};
