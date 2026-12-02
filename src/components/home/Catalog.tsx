"use client";

import { useEffect, useRef, useState } from "react";

import ProductCard, { type ProductCardData } from "@/components/ProductCard";

type CatalogCategory = { slug: string; name: string };
type ProductPage = {
  items: ProductCardData[];
  pagination: { hasNextPage: boolean; nextCursor: string | null };
};

const SORT_OPTIONS = [
  { value: "newest", label: "Featured" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "name_asc", label: "Name: A to Z" },
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]["value"];

const PAGE_SIZE = 12;

async function fetchProducts(params: { category: string | null; sort: SortValue; cursor?: string }) {
  const search = new URLSearchParams({ sort: params.sort, limit: String(PAGE_SIZE) });
  if (params.category) search.set("category", params.category);
  if (params.cursor) search.set("cursor", params.cursor);
  const response = await fetch(`/api/products?${search}`);
  if (!response.ok) throw new Error(`Failed to load products (${response.status})`);
  return (await response.json()) as ProductPage;
}

export default function Catalog({
  categories,
  initialPage,
}: {
  categories: CatalogCategory[];
  initialPage: ProductPage;
}) {
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<SortValue>("newest");
  const [page, setPage] = useState<ProductPage>(initialPage);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isFirstRender = useRef(true);

  useEffect(() => {
    // The server already rendered the default view.
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    let isCancelled = false;
    setIsLoading(true);
    setError(null);
    fetchProducts({ category, sort })
      .then((result) => !isCancelled && setPage(result))
      .catch(() => !isCancelled && setError("Couldn't load products. Please try again."))
      .finally(() => !isCancelled && setIsLoading(false));

    return () => {
      isCancelled = true;
    };
  }, [category, sort]);

  async function loadMore() {
    if (!page.pagination.nextCursor) return;
    setIsLoading(true);
    try {
      const next = await fetchProducts({ category, sort, cursor: page.pagination.nextCursor });
      setPage((current) => ({ items: [...current.items, ...next.items], pagination: next.pagination }));
    } catch {
      setError("Couldn't load more products.");
    } finally {
      setIsLoading(false);
    }
  }

  const pills = [{ slug: null, name: "All" }, ...categories];

  return (
    <section id="catalog" className="scroll-mt-20 py-16 lg:py-24">
      <div className="container-site">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="eyebrow">Catalog // {String(page.items.length).padStart(2, "0")} items</p>
            <h2 className="mt-3 text-4xl font-extrabold uppercase tracking-tighter text-heading md:text-5xl">
              The collection
            </h2>
          </div>

          <label className="flex items-center gap-3 text-sm text-muted">
            <span className="font-mono text-xs uppercase tracking-wider">Sort</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortValue)}
              className="rounded-full border border-line bg-raised px-4 py-2.5 text-sm text-heading focus:border-muted focus:outline-none"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="-mx-5 mt-8 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0">
          <ul className="flex gap-2" aria-label="Filter by category">
            {pills.map((pill) => {
              const isActive = pill.slug === category;
              return (
                <li key={pill.slug ?? "all"}>
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setCategory(pill.slug)}
                    className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors duration-200 ${
                      isActive
                        ? "border-heading bg-heading font-medium text-surface"
                        : "border-line text-muted hover:border-muted hover:text-heading"
                    }`}
                  >
                    {pill.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {error && <p className="mt-6 text-sm text-red-400">{error}</p>}

        {page.items.length === 0 && !isLoading ? (
          <p className="mt-10 rounded-2xl border border-dashed border-line p-14 text-center text-muted">
            No products in this category yet.
          </p>
        ) : (
          <div
            aria-busy={isLoading}
            className={`mt-10 grid grid-cols-2 gap-3 transition-opacity duration-200 sm:gap-5 md:grid-cols-3 lg:grid-cols-4 ${
              isLoading ? "opacity-50" : ""
            }`}
          >
            {page.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}

        {page.pagination.hasNextPage && (
          <div className="mt-12 flex justify-center">
            <button type="button" onClick={loadMore} disabled={isLoading} className="btn-outline px-8">
              {isLoading ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
