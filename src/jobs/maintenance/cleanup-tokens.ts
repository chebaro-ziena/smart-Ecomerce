import { prismaVerificationTokenStore } from "@/lib/auth/verification-token.store";
import type { JobHandler } from "@/workers/runtime";

// Keep recently expired/used tokens briefly so the verify page can still say
// "expired" or "already used" rather than "invalid".
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export const cleanupExpiredVerificationTokens: JobHandler<"maintenance", "cleanup-expired-verification-tokens"> = async (_payload, context) => {
  const deleted = await prismaVerificationTokenStore.deleteExpiredTokens(new Date(Date.now() - RETENTION_MS));
  context.log.info("verification tokens cleaned up", { deleted });
  return { deleted };
};
