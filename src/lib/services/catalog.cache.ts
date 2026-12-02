import { cacheLife, cacheTag, revalidateTag } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getProducts } from "@/lib/services/product.service";
import { getCategoryTiles, getStoreStats } from "@/lib/services/storefront.service";
import type { ProductQuery } from "@/lib/validation/product";

/**
 * Cached reads for the public storefront (Next 16 Cache Components).
 *
 * Everything here is tagged `catalog`. Any write that changes what shoppers
 * see (admin create/update/delete, stock reserved by a paid order) must call
 * `invalidateCatalog()` so the next request gets fresh data.
 */
export const CATALOG_TAG = "catalog";

export async function getCachedProducts(query: ProductQuery) {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);
  return getProducts(query);
}

export async function getCachedCategoryTiles() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return getCategoryTiles();
}

export async function getCachedStoreStats() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  return getStoreStats();
}

export async function getCachedProduct(id: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG, `product:${id}`);
  return prisma.product.findFirst({
    where: { id, published: true },
    include: { category: { select: { id: true, name: true, slug: true } } },
  });
}

export async function getCachedRelatedProducts(productId: string, categoryId: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);
  return prisma.product.findMany({
    where: { published: true, categoryId, NOT: { id: productId } },
    orderBy: { createdAt: "desc" },
    take: 4,
    include: { category: { select: { name: true } } },
  });
}

/** Expire all cached catalog data immediately (usable from Route Handlers and services). */
export function invalidateCatalog() {
  revalidateTag(CATALOG_TAG, { expire: 0 });
}
