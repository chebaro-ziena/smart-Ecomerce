import Link from "next/link";
import { Suspense } from "react";

import ProductCard from "@/components/ProductCard";
import { CatalogSkeleton } from "@/components/skeletons";
import { getCachedCategoryTiles, getCachedProducts } from "@/lib/services/catalog.cache";


const PRODUCTS_PER_PAGE = 20;

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "name_asc", label: "Name: A to Z" },
] as const;

type SortValue = "newest" | "oldest" | "price_asc" | "price_desc" | "name_asc" | "name_desc";

const SORT_VALUES: readonly SortValue[] = [
  "newest",
  "oldest",
  "price_asc",
  "price_desc",
  "name_asc",
  "name_desc",
];

const isSortValue = (value: string | undefined): value is SortValue =>
  SORT_VALUES.some((sort) => sort === value);

function buildUrl(params: { category?: string; cursor?: string | null; sort?: string }) {
  const search = new URLSearchParams();
  if (params.category) search.set("category", params.category);
  if (params.sort && params.sort !== "newest") search.set("sort", params.sort);
  if (params.cursor) search.set("cursor", params.cursor);
  const query = search.toString();
  return query ? `/shop?${query}` : "/shop";
}

type ShopSearchParams = Promise<{ category?: string; cursor?: string; sort?: string }>;

/** searchParams are request data, so the listing streams in behind a skeleton. */
export default function ShopPage(props: { searchParams: ShopSearchParams }) {
  return (
    <Suspense fallback={<CatalogSkeleton />}>
      <ShopContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ShopContent(props: { searchParams: ShopSearchParams }) {
  const searchParams = await props.searchParams;
  const category = searchParams.category;
  const sort: SortValue = isSortValue(searchParams.sort) ? searchParams.sort : "newest";

  const [productsResult, categories] = await Promise.all([
    getCachedProducts({ category, cursor: searchParams.cursor, limit: PRODUCTS_PER_PAGE, sort }).catch(
      (error: unknown) => {
        console.error("Failed to load products:", error);
        return null;
      },
    ),
    getCachedCategoryTiles().catch(() => []),
  ]);

  const products = productsResult?.items ?? [];
  const pagination = productsResult?.pagination;
  const activeCategory = categories.find((c) => c.slug === category);

  return (
    <>
      <section className="border-b border-line">
        <div className="container-site py-16 text-center lg:py-20">
          <nav aria-label="Breadcrumb" className="text-sm text-body/70">
            <Link href="/" className="hover:text-primary">Home</Link>
            <span className="mx-2" aria-hidden="true">/</span>
            <span className="text-body">{activeCategory ? activeCategory.name : "Shop"}</span>
          </nav>
          <h1 className="mt-4 text-4xl font-extrabold uppercase tracking-tighter text-heading md:text-6xl">
            {activeCategory ? activeCategory.name : "Shop All"}
          </h1>
          <p className="mx-auto mt-4 max-w-lg text-body/80">
            Browse every product, filter by category and sort by price.
          </p>
        </div>
      </section>

      <div className="container-site py-12 lg:py-16">
        <div className="flex flex-col gap-6 border-b border-line pb-6 lg:flex-row lg:items-center lg:justify-between">
          <ul className="flex flex-wrap gap-2" aria-label="Categories">
            <li>
              <FilterPill href={buildUrl({ sort })} active={!category}>All</FilterPill>
            </li>
            {categories.map((c) => (
              <li key={c.slug}>
                <FilterPill href={buildUrl({ category: c.slug, sort })} active={category === c.slug}>
                  {c.name}
                </FilterPill>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="text-body/70">Sort by:</span>
            {SORT_OPTIONS.map((option) => (
              <Link
                key={option.value}
                href={buildUrl({ category, sort: option.value })}
                aria-current={sort === option.value ? "true" : undefined}
                className={`transition-colors hover:text-primary ${
                  sort === option.value ? "font-semibold text-primary underline underline-offset-4" : "text-body"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </div>
        </div>

        <p className="mt-6 text-sm text-body/70">
          Showing {products.length} {products.length === 1 ? "product" : "products"}
        </p>

        {products.length === 0 ? (
          <div className="mt-8 rounded border border-dashed border-line bg-tint/50 p-14 text-center text-body/80">
            No products here yet.{" "}
            <Link href="/shop" className="font-medium text-primary underline underline-offset-4">
              Browse everything
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}

        {pagination?.hasNextPage && pagination.nextCursor && (
          <div className="mt-14 flex justify-center">
            <Link href={buildUrl({ category, sort, cursor: pagination.nextCursor })} className="btn-outline">
              Load more
            </Link>
          </div>
        )}
      </div>
    </>
  );
}

function FilterPill({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`inline-block rounded-full border px-4 py-2 text-sm font-medium transition-colors duration-300 ${
        active
          ? "border-body bg-body text-surface"
          : "border-line bg-surface text-body hover:border-body"
      }`}
    >
      {children}
    </Link>
  );
}
