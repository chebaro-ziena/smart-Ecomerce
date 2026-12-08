import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Real-PostgreSQL tests for the guarantees mocks cannot prove: row locks,
 * unique indexes and transactional fulfilment under concurrency.
 * Run with TEST_DATABASE_URL pointing at a disposable, migrated database.
 */
vi.mock("@/lib/queues/payment.queue", () => ({ queuePaymentSucceeded: vi.fn(async () => "job") }));

import { prisma } from "@/lib/prisma";
import { applyPaymentEvent } from "@/lib/services/payment-events.service";
import { prismaVerificationTokenStore } from "@/lib/auth/verification-token.store";
import { issueVerificationToken, verifyEmailToken } from "@/lib/auth/verification-token";
import type { VerifiedPaymentEvent } from "@/lib/payments/types";

const enabled = Boolean(process.env.TEST_DATABASE_URL);

const resetDatabase = async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "PaymentEvent","Receipt","InventoryMovement","Payment","OrderItem","Order","EmailVerificationToken","AiAnalysisJob","Product","Category","User" CASCADE`,
  );
};

const seedOrder = async ({ stock = 10, quantity = 2, price = 25 } = {}) => {
  const user = await prisma.user.create({ data: { email: `u${Date.now()}${Math.random()}@test.local`, passwordHash: "x", emailVerified: new Date() } });
  const product = await prisma.product.create({ data: { name: "Widget", description: "d", imageUrl: "/x.png", tags: "", price, stock } });
  const order = await prisma.order.create({
    data: { userId: user.id, total: price * quantity, items: { create: { productId: product.id, quantity, price } } },
  });
  const payment = await prisma.payment.create({
    data: { orderId: order.id, provider: "mock", providerPaymentId: `mock_${order.id}`, amount: price * quantity },
  });
  return { user, product, order, payment };
};

const eventFor = (
  payment: { providerPaymentId: string | null; amount: number },
  overrides: Partial<VerifiedPaymentEvent> = {},
): VerifiedPaymentEvent => ({
  provider: "mock",
  eventId: `evt_${Math.random()}`,
  type: "payment.succeeded",
  providerPaymentId: payment.providerPaymentId ?? "",
  amount: payment.amount,
  currency: "USD",
  occurredAt: new Date(),
  payloadHash: "h",
  ...overrides,
});

describe.skipIf(!enabled)("payment processing (PostgreSQL)", () => {
  beforeEach(resetDatabase);
  afterAll(async () => prisma.$disconnect());

  it("processes a webhook delivered 5 times concurrently exactly once", async () => {
    const { payment, product, order } = await seedOrder({ stock: 10, quantity: 2 });
    const event = eventFor(payment, { eventId: "evt_dup" });

    const results = await Promise.all(Array.from({ length: 5 }, () => applyPaymentEvent(event, "webhook")));

    expect(results.filter((result) => result.outcome === "applied")).toHaveLength(1);
    expect(await prisma.paymentEvent.count()).toBe(1);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(8);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PAID");
  });

  it("deducts stock once when webhook and reconciliation both report success", async () => {
    const { payment, product } = await seedOrder({ stock: 10, quantity: 3 });

    await Promise.all([
      applyPaymentEvent(eventFor(payment, { eventId: "evt_webhook" }), "webhook"),
      applyPaymentEvent(eventFor(payment, { eventId: `reconcile:${payment.id}:succeeded` }), "reconciliation"),
    ]);

    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(7);
    expect(await prisma.inventoryMovement.count({ where: { reason: "SALE" } })).toBe(1);
  });

  it("ignores a failure event that arrives after success (out of order)", async () => {
    const { payment } = await seedOrder();
    await applyPaymentEvent(eventFor(payment), "webhook");
    const late = await applyPaymentEvent(eventFor(payment, { type: "payment.failed" }), "webhook");

    expect(late.outcome).toBe("ignored_stale");
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe("SUCCEEDED");
  });

  it("records captured money but leaves the order for a human when stock ran out", async () => {
    const { payment, product, order } = await seedOrder({ stock: 1, quantity: 2 });
    const result = await applyPaymentEvent(eventFor(payment), "webhook");

    expect(result.outcome).toBe("applied_needs_attention");
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe("SUCCEEDED");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(1);
  });

  it("rejects an event whose amount does not match the payment", async () => {
    const { payment, order } = await seedOrder();
    const result = await applyPaymentEvent(eventFor(payment, { amount: 0.01 }), "webhook");

    expect(result.outcome).toBe("rejected_amount_mismatch");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING");
  });

  it("verifies an email token exactly once under concurrency", async () => {
    const user = await prisma.user.create({ data: { email: "v@test.local", passwordHash: "x" } });
    const { rawToken } = await issueVerificationToken(prismaVerificationTokenStore, user.id);

    const outcomes = await Promise.all(Array.from({ length: 4 }, () => verifyEmailToken(prismaVerificationTokenStore, rawToken)));

    expect(outcomes.filter((outcome) => outcome === "verified")).toHaveLength(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerified).not.toBeNull();
  });
});
