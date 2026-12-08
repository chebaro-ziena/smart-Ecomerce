import { prisma } from "@/lib/prisma";
import type { VerificationTokenStore } from "./verification-token";

export const prismaVerificationTokenStore: VerificationTokenStore = {
  replaceUserTokens: async (userId, tokenHash, expiresAt) => {
    await prisma.$transaction([
      prisma.emailVerificationToken.deleteMany({ where: { userId, usedAt: null } }),
      prisma.emailVerificationToken.create({ data: { userId, tokenHash, expiresAt } }),
    ]);
  },

  consumeToken: (tokenHash, now) =>
    prisma.$transaction(async (tx) => {
      // Conditional update is the race guard: only one request can flip usedAt.
      const { count } = await tx.emailVerificationToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (count !== 1) return null;

      const token = await tx.emailVerificationToken.findUniqueOrThrow({ where: { tokenHash }, select: { userId: true } });
      await tx.user.updateMany({ where: { id: token.userId, emailVerified: null }, data: { emailVerified: now } });
      // Any other outstanding links for this user are now pointless.
      await tx.emailVerificationToken.updateMany({ where: { userId: token.userId, usedAt: null }, data: { usedAt: now } });
      return { userId: token.userId };
    }),

  findToken: (tokenHash) =>
    prisma.emailVerificationToken.findUnique({ where: { tokenHash }, select: { usedAt: true, expiresAt: true } }),

  deleteExpiredTokens: async (before) => {
    const { count } = await prisma.emailVerificationToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: before } }, { usedAt: { lt: before } }] },
    });
    return count;
  },
};
