import { type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";


export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  secret: process.env.NEXTAUTH_SECRET,
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        });
        if (!user) return null;

        const valid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!valid) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          emailVerified: user.emailVerified !== null,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
        // `user` may be next-auth's AdapterUser, where emailVerified is Date | null.
        token.emailVerified = user.emailVerified === true || user.emailVerified instanceof Date;
      }
      // An unverified token must notice verification without forcing a re-login.
      // The DB is only consulted while unverified, so verified sessions cost nothing.
      if (token.id && token.emailVerified !== true) {
        const current = await prisma.user.findUnique({
          where: { id: token.id },
          select: { emailVerified: true },
        });
        token.emailVerified = current?.emailVerified != null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role;
        session.user.id = token.id;
        session.user.emailVerified = token.emailVerified === true;
      }
      return session;
    },
  },
};
