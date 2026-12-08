import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyEmailToken } from "@/lib/auth/verification-token";
import { prismaVerificationTokenStore } from "@/lib/auth/verification-token.store";
import { clientIp, enforceRateLimit, rateLimiters } from "@/lib/rate-limit";
import { captureError } from "@/lib/observability/log";

const bodySchema = z.object({ token: z.string().min(1).max(128) });

const MESSAGES = {
  verified: "Your email address is verified.",
  expired: "This verification link has expired. Request a new one.",
  used: "This verification link was already used.",
  invalid: "This verification link is invalid.",
} as const;

/**
 * POST (not GET) so link scanners that prefetch email URLs cannot consume
 * the token; the /verify-email page submits it from the browser.
 */
export async function POST(request: Request) {
  try {
    const limited = await enforceRateLimit(rateLimiters.verifyEmail, clientIp(request));
    if (limited) return limited;

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ status: "invalid", message: MESSAGES.invalid }, { status: 400 });

    const status = await verifyEmailToken(prismaVerificationTokenStore, parsed.data.token);
    const httpStatus = status === "verified" ? 200 : status === "expired" ? 410 : status === "used" ? 409 : 400;
    return NextResponse.json({ status, message: MESSAGES[status] }, { status: httpStatus });
  } catch (error) {
    captureError(error, { tags: { feature: "authentication", operation: "verify-email" } });
    return NextResponse.json({ error: "Unable to verify email." }, { status: 500 });
  }
}
