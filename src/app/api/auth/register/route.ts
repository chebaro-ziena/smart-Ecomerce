import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registerSchema } from "@/lib/validation/auth";
import { clientIp, enforceRateLimit, rateLimiters } from "@/lib/rate-limit";
import { queueAccountExistsNotice, queueVerificationEmail } from "@/lib/queues/email.queue";
import { captureError, log } from "@/lib/observability/log";

// Same body and status whether or not the address was already registered,
// so this endpoint cannot be used to discover which emails have accounts.
const ACCEPTED = {
  message: "Account created. Check your email to verify your address.",
};

const acceptedResponse = () => NextResponse.json(ACCEPTED, { status: 202 });

/** Queueing is best-effort: a Redis outage must not fail registration (users can resend). */
const enqueueSafely = async (work: () => Promise<string>, operation: string) => {
  try {
    await work();
  } catch (error) {
    log.error("failed to enqueue registration email", { operation, error });
    captureError(error, { tags: { feature: "authentication", operation } });
  }
};

const notifyExistingAccount = async (userId: string, email: string) => {
  // Reuse the per-inbox limiter so this cannot be used to spam a victim.
  const limited = await enforceRateLimit(rateLimiters.resendVerificationEmail, email);
  if (!limited) await enqueueSafely(() => queueAccountExistsNotice(userId), "account-exists-notice");
};

export async function POST(req: NextRequest) {
  try {
    const rateLimitResponse = await enforceRateLimit(rateLimiters.register, clientIp(req));
    if (rateLimitResponse) return rateLimitResponse;

    const result = registerSchema.safeParse(await req.json().catch(() => null));
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid registration data", issues: result.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const { name, email, password } = result.data;

    // Hash before the existence check so both paths take similar time.
    const passwordHash = await bcrypt.hash(password, 12);

    const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingUser) {
      await notifyExistingAccount(existingUser.id, email);
      return acceptedResponse();
    }

    let userId: string;
    try {
      const user = await prisma.user.create({
        data: { name, email, passwordHash, role: "CUSTOMER", emailVerified: null },
        select: { id: true },
      });
      userId = user.id;
    } catch (error) {
      // Concurrent registration of the same email: treat like an existing account.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return acceptedResponse();
      }
      throw error;
    }

    await enqueueSafely(() => queueVerificationEmail(userId), "queue-verification-email");
    return acceptedResponse();
  } catch (error) {
    captureError(error, { tags: { feature: "authentication", operation: "register" } });
    return NextResponse.json({ error: "Unable to create account." }, { status: 500 });
  }
}
