import Image from "next/image";
import Link from "next/link";

import { ProductBadges } from "@/components/ProductBadge";
import type { ProductCardData } from "@/components/ProductCard";
import { formatPrice } from "@/lib/storefront.config";

type Metric = { value: string; label: string };

export default function Hero({ flagship, metrics }: { flagship?: ProductCardData; metrics: Metric[] }) {
  return (
    <section className="border-b border-line">
      <div className="container-site grid gap-12 py-16 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-16 lg:py-24">
        <div>
          <p className="eyebrow">
            <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-primary align-middle" aria-hidden="true" />
            Season 01 // Now live
          </p>
          <h1 className="mt-6 text-5xl font-extrabold uppercase leading-[0.92] tracking-tighter text-heading sm:text-6xl xl:text-[5.5rem]">
            Objects
            <br />
            for motion.
            <br />
            <span className="text-muted">Built to last.</span>
          </h1>
          <p className="mt-6 max-w-md text-base leading-relaxed text-body">
            Electronics, apparel, home goods and accessories, curated in one place. Every listing
            is written by AI from a single product photo.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="#catalog" className="btn-primary px-7">
              Explore Catalog
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/shop" className="btn-outline px-7">
              View all
            </Link>
          </div>

          {metrics.length > 0 && (
            <dl className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-line pt-6">
              {metrics.map((metric) => (
                <div key={metric.label} className="flex flex-col-reverse">
                  <dt className="mt-1 font-mono text-[11px] uppercase tracking-wider text-muted">{metric.label}</dt>
                  <dd className="font-mono text-2xl text-heading">{metric.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {flagship && (
          <Link
            href={`/products/${flagship.id}`}
            className="group relative block overflow-hidden rounded-3xl border border-line bg-tint"
          >
            <div className="relative aspect-[4/5] overflow-hidden bg-raised">
              <Image
                src={flagship.imageUrl}
                alt={flagship.name}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 45vw"
                className="object-cover transition-transform duration-700 ease-soft group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/10 to-transparent" />
            </div>
            <div className="absolute left-5 top-5 flex gap-1.5">
              <span className="rounded-full bg-surface/80 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-heading ring-1 ring-line backdrop-blur">
                Flagship
              </span>
              <ProductBadges createdAt={flagship.createdAt} stock={flagship.stock} />
            </div>
            <div className="absolute inset-x-5 bottom-5 flex items-end justify-between gap-4">
              <div className="min-w-0">
                {flagship.category?.name && (
                  <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted">{flagship.category.name}</p>
                )}
                <p className="mt-1 truncate text-xl font-semibold text-heading">{flagship.name}</p>
              </div>
              <p className="shrink-0 rounded-full bg-heading px-4 py-2 font-mono text-sm text-surface">
                {formatPrice(flagship.price)}
              </p>
            </div>
          </Link>
        )}
      </div>
    </section>
  );
}
