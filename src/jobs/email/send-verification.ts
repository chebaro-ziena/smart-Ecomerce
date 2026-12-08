import { prisma } from "@/lib/prisma";
import { appUrl, getEmailProvider } from "@/lib/email";
import { verificationEmail } from "@/lib/email/templates";
import { issueVerificationToken, VERIFICATION_TOKEN_TTL_MS } from "@/lib/auth/verification-token";
import { prismaVerificationTokenStore } from "@/lib/auth/verification-token.store";
import { PermanentJobError } from "@/jobs/errors";
import type { JobHandler } from "@/workers/runtime";
import { deliver } from "./deliver";

/**
 * The token is minted here, inside the worker, so the raw token never sits in
 * Redis. A retry mints a fresh token and invalidates the undelivered one.
 */
export const sendVerification: JobHandler<"email", "send-verification"> = async ({ userId }, context) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, emailVerified: true },
  });
  if (!user) throw new PermanentJobError("USER_NOT_FOUND");
  if (user.emailVerified) {
    context.log.info("user already verified; skipping");
    return { skipped: "already_verified" };
  }

  const { rawToken } = await issueVerificationToken(prismaVerificationTokenStore, userId);
  const link = `${appUrl()}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const ttlMinutes = VERIFICATION_TOKEN_TTL_MS / 60_000;

  return deliver(getEmailProvider(), verificationEmail(user.email, user.name, link, ttlMinutes));
};
