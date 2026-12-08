import { createHash, randomBytes } from "crypto";

export const VERIFICATION_TOKEN_TTL_MS = 30 * 60 * 1000;

// 32 random bytes -> 43 base64url characters.
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

export const generateRawToken = () => randomBytes(32).toString("base64url");

/**
 * SHA-256 (not bcrypt) is correct here: the token has 256 bits of entropy,
 * so it cannot be brute-forced, and a deterministic hash allows an indexed lookup.
 */
export const hashToken = (rawToken: string) => createHash("sha256").update(rawToken).digest("hex");

export type StoredToken = { usedAt: Date | null; expiresAt: Date };

export type VerificationTokenStore = {
  /** Invalidates the user's previous unused tokens and stores the new hash. */
  replaceUserTokens: (userId: string, tokenHash: string, expiresAt: Date) => Promise<void>;
  /**
   * Atomically marks an unused, unexpired token as used and verifies the user.
   * Returns null when no token qualified (so concurrent requests cannot both succeed).
   */
  consumeToken: (tokenHash: string, now: Date) => Promise<{ userId: string } | null>;
  findToken: (tokenHash: string) => Promise<StoredToken | null>;
  deleteExpiredTokens: (before: Date) => Promise<number>;
};

export const issueVerificationToken = async (store: VerificationTokenStore, userId: string, now = new Date()) => {
  const rawToken = generateRawToken();
  const expiresAt = new Date(now.getTime() + VERIFICATION_TOKEN_TTL_MS);
  await store.replaceUserTokens(userId, hashToken(rawToken), expiresAt);
  return { rawToken, expiresAt };
};

export type VerifyOutcome = "verified" | "expired" | "used" | "invalid";

export const verifyEmailToken = async (
  store: VerificationTokenStore,
  rawToken: string,
  now = new Date(),
): Promise<VerifyOutcome> => {
  if (!TOKEN_FORMAT.test(rawToken)) return "invalid";
  const tokenHash = hashToken(rawToken);

  if (await store.consumeToken(tokenHash, now)) return "verified";

  // Classify only for a helpful message; the token is already unusable.
  const stored = await store.findToken(tokenHash);
  if (!stored) return "invalid";
  if (stored.usedAt) return "used";
  if (stored.expiresAt <= now) return "expired";
  return "invalid";
};
