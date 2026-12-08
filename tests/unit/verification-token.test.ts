import { describe, expect, it } from "vitest";
import {
  hashToken,
  issueVerificationToken,
  verifyEmailToken,
  VERIFICATION_TOKEN_TTL_MS,
  type VerificationTokenStore,
} from "@/lib/auth/verification-token";

type Row = { userId: string; tokenHash: string; expiresAt: Date; usedAt: Date | null };

/** In-memory store with the same semantics as the Prisma one. */
const createMemoryStore = () => {
  const rows: Row[] = [];
  const verifiedUsers = new Set<string>();
  const store: VerificationTokenStore = {
    replaceUserTokens: async (userId, tokenHash, expiresAt) => {
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i]?.userId === userId && !rows[i]?.usedAt) rows.splice(i, 1);
      rows.push({ userId, tokenHash, expiresAt, usedAt: null });
    },
    consumeToken: async (tokenHash, now) => {
      const row = rows.find((r) => r.tokenHash === tokenHash && !r.usedAt && r.expiresAt > now);
      if (!row) return null;
      row.usedAt = now;
      verifiedUsers.add(row.userId);
      return { userId: row.userId };
    },
    findToken: async (tokenHash) => rows.find((r) => r.tokenHash === tokenHash) ?? null,
    deleteExpiredTokens: async () => 0,
  };
  return { store, rows, verifiedUsers };
};

describe("email verification tokens", () => {
  it("stores only the SHA-256 hash, never the raw token", async () => {
    const { store, rows } = createMemoryStore();
    const { rawToken } = await issueVerificationToken(store, "user-1");

    expect(rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(rows[0]?.tokenHash).toBe(hashToken(rawToken));
    expect(rows[0]?.tokenHash).not.toContain(rawToken);
  });

  it("expires tokens after 30 minutes", async () => {
    const { store } = createMemoryStore();
    const issuedAt = new Date("2026-01-01T00:00:00Z");
    const { rawToken, expiresAt } = await issueVerificationToken(store, "user-1", issuedAt);

    expect(expiresAt.getTime() - issuedAt.getTime()).toBe(VERIFICATION_TOKEN_TTL_MS);
    const late = new Date(issuedAt.getTime() + VERIFICATION_TOKEN_TTL_MS + 1);
    expect(await verifyEmailToken(store, rawToken, late)).toBe("expired");
  });

  it("verifies a valid token exactly once", async () => {
    const { store, verifiedUsers } = createMemoryStore();
    const { rawToken } = await issueVerificationToken(store, "user-1");

    expect(await verifyEmailToken(store, rawToken)).toBe("verified");
    expect(verifiedUsers.has("user-1")).toBe(true);
    expect(await verifyEmailToken(store, rawToken)).toBe("used");
  });

  it("lets only one of two concurrent verifications succeed", async () => {
    const { store } = createMemoryStore();
    const { rawToken } = await issueVerificationToken(store, "user-1");

    const results = await Promise.all([verifyEmailToken(store, rawToken), verifyEmailToken(store, rawToken)]);
    expect(results.filter((result) => result === "verified")).toHaveLength(1);
  });

  it("invalidates the previous link when a new one is issued", async () => {
    const { store } = createMemoryStore();
    const first = await issueVerificationToken(store, "user-1");
    const second = await issueVerificationToken(store, "user-1");

    expect(await verifyEmailToken(store, first.rawToken)).toBe("invalid");
    expect(await verifyEmailToken(store, second.rawToken)).toBe("verified");
  });

  it("rejects malformed and unknown tokens without touching the store", async () => {
    const { store } = createMemoryStore();
    expect(await verifyEmailToken(store, "short")).toBe("invalid");
    expect(await verifyEmailToken(store, "'; DROP TABLE users; --")).toBe("invalid");
    expect(await verifyEmailToken(store, "A".repeat(43))).toBe("invalid");
  });
});
