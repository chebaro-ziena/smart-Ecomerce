-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Payment_idempotencyKey_key" ON "Payment"("idempotencyKey");

-- At most one PENDING payment per order, even under concurrent requests.
-- (Partial index: not expressible in schema.prisma, so it lives only here.)
CREATE UNIQUE INDEX "Payment_one_pending_per_order"
  ON "Payment"("orderId")
  WHERE "status" = 'PENDING';
