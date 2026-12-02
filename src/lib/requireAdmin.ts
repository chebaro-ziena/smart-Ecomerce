import { getServerSession } from "next-auth";
import { connection } from "next/server";
import { authOptions } from "@/lib/auth";

export async function requireAdmin() {
  // Session reads are per-request: tell Next 16 not to prerender past this point
  // (next-auth uses crypto randomness, which is not allowed during prerender).
  await connection();
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "ADMIN") {
    return null;
  }
  return session;
}
