import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma, type PaymentStatus } from "@prisma/client";

const prismaMock = vi.hoisted(() => ({
  paymentEvent: { findUnique: vi.fn() },
  $transaction: vi.fn(),
}));
const queueMock = vi.hoisted(() => ({ queuePaymentSucceeded: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/queues/payment.queue", () => queueMock);

import { amountsMatch, applyPaymentEvent, decideTransition } from "@/lib/services/payment-events.service";
import type { VerifiedPaymentEvent } from "@/lib/payments/types";

const event: VerifiedPaymentEvent = {
  provider: "mock",
  eventId: "evt_1",
  type: "payment.succeeded",
  providerPaymentId: "mock_1",
  amount: 10,
  currency: "USD",
  occurredAt: new Date(),
  payloadHash: "h",
};

describe("payment state machine", () => {
  const cases: [PaymentStatus, VerifiedPaymentEvent["type"], boolean][] = [
    ["PENDING", "payment.succeeded", true],
    ["PENDING", "payment.failed", true],
    ["PENDING", "payment.expired", true],
    // Duplicates / replays
    ["SUCCEEDED", "payment.succeeded", false],
    ["FAILED", "payment.failed", false],
    // Out-of-order: a late failure must never undo a captured payment
    ["SUCCEEDED", "payment.failed", false],
    ["SUCCEEDED", "payment.expired", false],
    // Delayed success after failure/expiry: money was captured, honour it
    ["FAILED", "payment.succeeded", true],
    ["EXPIRED", "payment.succeeded", true],
    ["REFUNDED", "payment.succeeded", false],
  ];

  it.each(cases)("%s + %s -> apply=%s", (current, type, apply) => {
    expect(decideTransition(current, type).apply).toBe(apply);
  });

  it("compares amounts in cents and currencies case-insensitively", () => {
    expect(amountsMatch({ amount: 0.1 + 0.2, currency: "USD" }, { amount: 0.3, currency: "usd" })).toBe(true);
    expect(amountsMatch({ amount: 10, currency: "USD" }, { amount: 10.01, currency: "USD" })).toBe(false);
    expect(amountsMatch({ amount: 10, currency: "USD" }, { amount: 10, currency: "EUR" })).toBe(false);
  });
});

describe("applyPaymentEvent idempotency", () => {
  beforeEach(() => {
    prismaMock.paymentEvent.findUnique.mockReset();
    prismaMock.$transaction.mockReset();
    queueMock.queuePaymentSucceeded.mockReset();
  });

  it("short-circuits an already-recorded event without opening a transaction", async () => {
    prismaMock.paymentEvent.findUnique.mockResolvedValue({ paymentId: "pay_1" });

    const result = await applyPaymentEvent(event, "webhook");

    expect(result.outcome).toBe("duplicate");
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(queueMock.queuePaymentSucceeded).not.toHaveBeenCalled();
  });

  it("treats a concurrent duplicate (unique violation) as a duplicate, not an error", async () => {
    prismaMock.paymentEvent.findUnique.mockResolvedValue(null);
    prismaMock.$transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("unique", { code: "P2002", clientVersion: "5" }),
    );

    const result = await applyPaymentEvent(event, "webhook");

    expect(result.outcome).toBe("duplicate");
    expect(queueMock.queuePaymentSucceeded).not.toHaveBeenCalled();
  });

  it("enqueues post-payment work once for an applied success", async () => {
    prismaMock.paymentEvent.findUnique.mockResolvedValue(null);
    prismaMock.$transaction.mockResolvedValue({ outcome: "applied", paymentId: "pay_1", status: "SUCCEEDED" });
    const onStockChanged = vi.fn();

    await applyPaymentEvent(event, "webhook", { onStockChanged });

    expect(queueMock.queuePaymentSucceeded).toHaveBeenCalledOnce();
    expect(queueMock.queuePaymentSucceeded).toHaveBeenCalledWith("pay_1");
    expect(onStockChanged).toHaveBeenCalledOnce();
  });

  it("does not enqueue anything for stale events", async () => {
    prismaMock.paymentEvent.findUnique.mockResolvedValue(null);
    prismaMock.$transaction.mockResolvedValue({ outcome: "ignored_stale", paymentId: "pay_1", status: "SUCCEEDED" });

    await applyPaymentEvent(event, "webhook");
    expect(queueMock.queuePaymentSucceeded).not.toHaveBeenCalled();
  });

  it("keeps the DB result even if enqueueing fails (reconciliation recovers)", async () => {
    prismaMock.paymentEvent.findUnique.mockResolvedValue(null);
    prismaMock.$transaction.mockResolvedValue({ outcome: "applied", paymentId: "pay_1", status: "SUCCEEDED" });
    queueMock.queuePaymentSucceeded.mockRejectedValue(new Error("redis down"));

    await expect(applyPaymentEvent(event, "webhook")).resolves.toMatchObject({ outcome: "applied" });
  });
});
