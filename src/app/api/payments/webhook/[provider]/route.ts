import { NextResponse } from "next/server";

import { handleProviderWebhook } from "@/lib/services/payment.service";
import { invalidateCatalog } from "@/lib/services/catalog.cache";
import { InvalidWebhookSignatureError } from "@/lib/payments/types";
import { captureError, log } from "@/lib/observability/log";

type Params = { params: Promise<{ provider: string }> };

/**
 * Provider webhook receiver.
 * - 400 for unauthentic payloads (no detail is leaked to the caller).
 * - 200 for anything processed, including duplicates and stale events, so the
 *   provider stops redelivering.
 * - 500 for transient failures, so the provider retries later.
 */
export async function POST(request: Request, { params }: Params) {
  const { provider } = await params;
  // The signature covers the exact bytes, so read the raw body before parsing.
  const rawBody = await request.text();

  try {
    const result = await handleProviderWebhook(provider, rawBody, request.headers, { onStockChanged: invalidateCatalog });
    return NextResponse.json({ received: true, outcome: result.outcome });
  } catch (error) {
    if (error instanceof InvalidWebhookSignatureError) {
      log.warn("rejected payment webhook", { provider, reason: error.reason });
      captureError(error, { level: "warning", tags: { feature: "payments", operation: "webhook-verify", reason: error.reason } });
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    }
    if (error instanceof Error && error.message.startsWith("Unknown payment provider")) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    captureError(error, { tags: { feature: "payments", operation: "webhook-apply", provider } });
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
