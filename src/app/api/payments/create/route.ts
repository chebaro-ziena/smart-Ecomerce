import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

import { requireVerifiedUser } from "@/lib/auth-session";
import { createPayment } from "@/lib/services/payment.service";
import { enforceRateLimit , rateLimiters } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const user = await requireVerifiedUser();
    const rateLimitResponse = await enforceRateLimit(
      rateLimiters.payment,
      user.id,
    );

    if (rateLimitResponse) {
      return rateLimitResponse;
    }

    const body = await request.json();

    if (!body.orderId || typeof body.orderId !== "string") {
      return NextResponse.json(
        { error: "Order ID is required" },
        { status: 400 },
      );
    }

    const idempotencyKey =
      request.headers.get("Idempotency-Key") ?? undefined;

    if (
      idempotencyKey !== undefined &&
      (idempotencyKey.length < 8 || idempotencyKey.length > 255)
    ) {
      return NextResponse.json(
        { error: "Invalid Idempotency-Key header" },
        { status: 400 },
      );
    }

    const result = await createPayment(
      user.id,
      body.orderId,
      idempotencyKey,
    );

    return NextResponse.json({
      success: true,
      payment: result.payment,
      checkoutUrl: result.checkoutUrl,
    });
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "EMAIL_NOT_VERIFIED":
          return NextResponse.json(
            { error: "Verify your email address to continue.", code: "EMAIL_NOT_VERIFIED" },
            { status: 403 },
          );

        case "UNAUTHORIZED":
          return NextResponse.json(
            { error: "Unauthorized" },
            { status: 401 },
          );

        case "ORDER_NOT_FOUND":
          return NextResponse.json(
            { error: "Order not found" },
            { status: 404 },
          );

        case "ORDER_NOT_PENDING":
          return NextResponse.json(
            { error: "Order is not available for payment" },
            { status: 409 },
          );

        case "IDEMPOTENCY_KEY_REUSED":
          return NextResponse.json(
            {
              error:
                "Idempotency-Key was already used for a different request",
            },
            { status: 422 },
          );

        case "INVALID_ORDER_TOTAL":
          return NextResponse.json(
            { error: "Invalid order total" },
            { status: 400 },
          );
      }
    }

    Sentry.captureException(error, {
      tags: {
        feature: "payments",
        operation: "create-payment",
      },
    });

    return NextResponse.json(
      { error: "Failed to create payment" },
      { status: 500 },
    );
  }
}