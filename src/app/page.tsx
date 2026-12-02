import { Suspense } from "react";

import Catalog from "@/components/home/Catalog";
import Hero from "@/components/home/Hero";
import { CatalogSkeleton, HeroSkeleton } from "@/components/skeletons";
import {
  getCachedCategoryTiles,
  getCachedProducts,
  getCachedStoreStats,
} from "@/lib/services/catalog.cache";

const CATALOG_PAGE_SIZE = 12;
const FIRST_PAGE = { limit: CATALOG_PAGE_SIZE, sort: "newest" } as const;

const EMPTY_PAGE = {
  items: [],
  pagination: { limit: CATALOG_PAGE_SIZE, hasNextPage: false, nextCursor: null },
};

async function settle<T>(promise: Promise<T>, fallback: T, label: string): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    console.error(`Failed to load ${label}:`, error);
    return fallback;
  }
}

/**
 * The homepage has no per-request data: everything comes from the cached
 * catalog, so it is prerendered and served from the static shell. The
 * Suspense boundaries stream the sections in with skeletons on a cache miss.
 */
export default function HomePage() {
  return (
    <>
      <Suspense fallback={<HeroSkeleton />}>
        <HeroSection />
      </Suspense>
      <Suspense fallback={<CatalogSkeleton />}>
        <CatalogSection />
      </Suspense>
    </>
  );
}

async function HeroSection() {
  // Same arguments as CatalogSection, so both share one cache entry.
  const [page, stats] = await Promise.all([
    settle(getCachedProducts(FIRST_PAGE), EMPTY_PAGE, "products"),
    settle(getCachedStoreStats(), [], "store stats"),
  ]);

  const metrics =
    stats.length > 0
      ? [
          ...stats.map((stat) => ({ value: String(stat.value).padStart(2, "0"), label: stat.label })),
          { value: "AI", label: "Written listings" },
        ]
      : [];

  return <Hero flagship={page.items[0]} metrics={metrics} />;
}

async function CatalogSection() {
  const [page, categories] = await Promise.all([
    settle(getCachedProducts(FIRST_PAGE), EMPTY_PAGE, "products"),
    settle(getCachedCategoryTiles(), [], "categories"),
  ]);

  return (
    <Catalog categories={categories.map(({ slug, name }) => ({ slug, name }))} initialPage={page} />
  );
}
