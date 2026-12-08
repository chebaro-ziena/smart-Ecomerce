import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth-session";
import { clientIp, enforceRateLimit, rateLimiters } from "@/lib/rate-limit";
import { queueVerificationEmail } from "@/lib/queues/email.queue";
import { captureError } from "@/lib/observability/log";

const bodySchema = z.object({ email: z.string().trim().toLowerCase().email().max(255) }).partial();

// Identical for every outcome so the endpoint reveals nothing about accounts.
const generic = () =>
  NextResponse.json(
    { message: "If an unverified account exists for that address, a new verification email is on its way." },
    { status: 202 },
  );

/** Signed-in users resend for themselves; anonymous callers supply an email. */
export async function POST(request: Request) {
  try {
    const ipLimited = await enforceRateLimit(rateLimiters.resendVerificationIp, clientIp(request));
    if (ipLimited) return ipLimited;

    const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Invalid email address" }, { status: 400 });

    const sessionUser = await getCurrentUser();
    const email = sessionUser?.email ?? parsed.data.email;
    if (!email) return NextResponse.json({ error: "Email is required" }, { status: 400 });

    // Over the per-inbox limit: answer generically rather than 429, which would
    // reveal that this address recently received mail.
    const emailLimited = await enforceRateLimit(rateLimiters.resendVerificationEmail, email);
    if (emailLimited) return generic();

    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, emailVerified: true } });
    if (user && !user.emailVerified) await queueVerificationEmail(user.id);

    return generic();
  } catch (error) {
    captureError(error, { tags: { feature: "authentication", operation: "resend-verification" } });
    return NextResponse.json({ error: "Unable to process request." }, { status: 500 });
  }
}
