import { NextResponse } from "next/server";
import { z } from "zod";

import { requireVerifiedUser } from "@/lib/auth-session";
import { completeMockCheckout } from "@/lib/services/payment.service";
import { invalidateCatalog } from "@/lib/services/catalog.cache";
import { mockPaymentsEnabled } from "@/lib/payments/mock.provider";
import { enforceRateLimit, rateLimiters } from "@/lib/rate-limit";
import { captureError } from "@/lib/observability/log";

const bodySchema = z.object({
  paymentId: z.string().min(1).max(64),
  action: z.enum(["success", "failure"]),
});

/**
 * Development-only stand-in for the provider's hosted checkout. It does not
 * change payment status itself: the simulated provider emits a signed webhook
 * and only that verified event moves the payment and order.
 */
export async function POST(request: Request) {
  if (!mockPaymentsEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    const user = await requireVerifiedUser();

    const limited = await enforceRateLimit(rateLimiters.mockPayment, user.id);
    if (limited) return limited;

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid payment request" }, { status: 400 });

    const { redirectUrl, result } = await completeMockCheckout(user.id, parsed.data.paymentId, parsed.data.action, {
      onStockChanged: invalidateCatalog,
    });

    return NextResponse.json({ success: true, redirectUrl, outcome: result?.outcome ?? "already_processed" });
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "UNAUTHORIZED":
          return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        case "EMAIL_NOT_VERIFIED":
          return NextResponse.json({ error: "Verify your email address to continue.", code: "EMAIL_NOT_VERIFIED" }, { status: 403 });
        case "PAYMENT_NOT_FOUND":
          return NextResponse.json({ error: "Payment not found" }, { status: 404 });
      }
    }
    captureError(error, { tags: { feature: "payments", operation: "mock-checkout" } });
    return NextResponse.json({ error: "Failed to complete payment" }, { status: 500 });
  }
}
