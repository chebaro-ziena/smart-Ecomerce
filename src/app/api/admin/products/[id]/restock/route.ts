import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";

import { logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/requireAdmin";
import { invalidateCatalog } from "@/lib/services/catalog.cache";

const restockSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(10_000),
});

/**
 * Adds units to a product's stock. Uses an atomic increment so concurrent
 * restocks (or sales decrementing stock at the same moment) never overwrite
 * each other the way a read-then-set "stock = N" would.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = restockSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Quantity must be a whole number between 1 and 10,000." },
      { status: 400 },
    );
  }

  try {
    const product = await prisma.product.update({
      where: { id },
      data: { stock: { increment: parsed.data.quantity } },
      select: { id: true, stock: true },
    });

    invalidateCatalog();
    return NextResponse.json({ product });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }
    logError(error, { route: "/api/admin/products/[id]/restock POST", id });
    return NextResponse.json({ error: "Failed to restock product" }, { status: 500 });
  }
}
