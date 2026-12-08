import { prisma } from "@/lib/prisma";
import { getPaymentProvider } from "@/lib/payments";
import { hashPayload } from "@/lib/payments/webhook-signature";
import type { PaymentEventType, ProviderPaymentStatus } from "@/lib/payments/types";
import { applyPaymentEvent } from "@/lib/services/payment-events.service";
import { PermanentJobError } from "@/jobs/errors";
import type { JobHandler } from "@/workers/runtime";

const EVENT_FOR_STATUS: Partial<Record<ProviderPaymentStatus, PaymentEventType>> = {
  succeeded: "payment.succeeded",
  failed: "payment.failed",
  expired: "payment.expired",
};

/**
 * Asks the provider for the truth about one stale PENDING payment.
 * Only a definitive answer changes local state; "pending" and "unknown"
 * leave everything untouched (never cancel on uncertainty).
 */
export const reconcilePayment: JobHandler<"payment", "reconcile-payment"> = async ({ paymentId }, context) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { status: true, provider: true, providerPaymentId: true, amount: true, currency: true },
  });
  if (!payment) throw new PermanentJobError("PAYMENT_NOT_FOUND");
  if (payment.status !== "PENDING") return { skipped: "not_pending" };
  if (!payment.providerPaymentId) throw new PermanentJobError("MISSING_PROVIDER_REFERENCE");

  // Provider errors throw and are retried with backoff by the queue.
  const provider = getPaymentProvider(payment.provider);
  const snapshot = await provider.retrieveStatus(payment.providerPaymentId);
  await prisma.payment.update({ where: { id: paymentId }, data: { lastCheckedAt: new Date() } });

  const eventType = EVENT_FOR_STATUS[snapshot.status];
  if (!eventType) {
    context.log.info("reconciliation inconclusive; leaving payment pending", { providerStatus: snapshot.status });
    return { providerStatus: snapshot.status, changed: false };
  }

  // A success report without an amount is ambiguous: do not act on it.
  if (eventType === "payment.succeeded" && (snapshot.amount === null || snapshot.currency === null)) {
    context.log.warn("provider reported success without amount; not applying");
    return { providerStatus: snapshot.status, changed: false };
  }

  // Stable synthetic event id: repeated reconciliations of the same outcome dedupe.
  const eventId = `reconcile:${paymentId}:${snapshot.status}`;
  const result = await applyPaymentEvent(
    {
      provider: provider.name,
      eventId,
      type: eventType,
      providerPaymentId: payment.providerPaymentId,
      amount: snapshot.amount ?? payment.amount,
      currency: snapshot.currency ?? payment.currency,
      occurredAt: new Date(),
      payloadHash: hashPayload(JSON.stringify(snapshot)),
    },
    "reconciliation",
  );

  context.log.info("payment reconciled", { providerStatus: snapshot.status, outcome: result.outcome });
  return { providerStatus: snapshot.status, outcome: result.outcome };
};
