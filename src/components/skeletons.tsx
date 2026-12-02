/**
 * Suspense fallbacks. Each mirrors the layout of the real component so the
 * page doesn't jump when streamed content arrives.
 */

const Block = ({ className = "" }: { className?: string }) => (
  <div className={`animate-pulse rounded-lg bg-raised ${className}`} />
);

export function HeaderSkeleton() {
  return (
    <div className="sticky top-0 z-40 border-b border-white/[0.06] bg-surface/70 backdrop-blur-xl">
      <div className="container-site flex h-16 items-center gap-6">
        <Block className="h-4 w-40" />
        <Block className="ml-auto hidden h-10 w-72 rounded-full md:block" />
        <Block className="ml-auto h-9 w-9 rounded-full md:ml-0" />
      </div>
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-tint" aria-hidden="true">
      <Block className="aspect-square rounded-none" />
      <div className="space-y-2.5 p-4">
        <Block className="h-2.5 w-16" />
        <Block className="h-4 w-4/5" />
        <div className="flex items-center justify-between pt-3">
          <Block className="h-4 w-14" />
          <Block className="h-9 w-16 rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <ProductCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function HeroSkeleton() {
  return (
    <section className="border-b border-line" aria-busy="true" aria-label="Loading">
      <div className="container-site grid gap-12 py-16 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-16 lg:py-24">
        <div>
          <Block className="h-3 w-40" />
          <Block className="mt-6 h-14 w-full max-w-lg" />
          <Block className="mt-3 h-14 w-4/5 max-w-md" />
          <Block className="mt-3 h-14 w-3/5 max-w-sm" />
          <Block className="mt-6 h-4 w-full max-w-md" />
          <div className="mt-8 flex gap-3">
            <Block className="h-11 w-44 rounded-full" />
            <Block className="h-11 w-28 rounded-full" />
          </div>
        </div>
        <Block className="aspect-[4/5] rounded-3xl" />
      </div>
    </section>
  );
}

export function CatalogSkeleton() {
  return (
    <section className="py-16 lg:py-24" aria-busy="true" aria-label="Loading catalog">
      <div className="container-site">
        <Block className="h-3 w-32" />
        <Block className="mt-4 h-10 w-72" />
        <div className="mt-8 flex gap-2">
          {Array.from({ length: 5 }, (_, index) => (
            <Block key={index} className="h-9 w-24 rounded-full" />
          ))}
        </div>
        <div className="mt-10">
          <ProductGridSkeleton />
        </div>
      </div>
    </section>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div className="container-site py-10 lg:py-14" aria-busy="true" aria-label="Loading product">
      <Block className="h-3 w-48" />
      <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:gap-16">
        <Block className="aspect-[400/434] rounded-3xl" />
        <div className="space-y-4 lg:py-6">
          <Block className="h-3 w-24" />
          <Block className="h-12 w-4/5" />
          <Block className="h-7 w-28" />
          <Block className="h-24 w-full" />
          <Block className="h-12 w-60 rounded-full" />
        </div>
      </div>
    </div>
  );
}

/** Neutral fallback for the light-surface account/checkout/admin screens. */
export function PageSkeleton() {
  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-12" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-4 w-80 animate-pulse rounded bg-slate-200" />
      <div className="h-48 w-full animate-pulse rounded-xl bg-slate-200" />
      <div className="h-48 w-full animate-pulse rounded-xl bg-slate-200" />
    </div>
  );
}
