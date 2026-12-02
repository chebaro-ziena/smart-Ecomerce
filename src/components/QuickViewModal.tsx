"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ProductBadges } from "@/components/ProductBadge";
import type { ProductCardData } from "@/components/ProductCard";
import { useAddToCart } from "@/hooks/useAddToCart";
import { formatPrice } from "@/lib/storefront.config";

export default function QuickViewModal({
  product,
  onClose,
}: {
  product: ProductCardData;
  onClose: () => void;
}) {
  const { addToCart, isAdding } = useAddToCart(product.id);
  const [quantity, setQuantity] = useState(1);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isOutOfStock = product.stock <= 0;
  const tags = product.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      previouslyFocused?.focus();
    };
  }, [onClose]);

  async function handleAdd() {
    if (await addToCart(quantity)) onClose();
  }

  const specs = [
    { label: "SKU", value: product.id.slice(-8).toUpperCase() },
    { label: "Category", value: product.category?.name ?? "Uncategorised" },
    { label: "Availability", value: isOutOfStock ? "Sold out" : `${product.stock} in stock` },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-fade-in bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`quick-view-${product.id}`}
        tabIndex={-1}
        className="relative grid max-h-[92vh] w-full max-w-4xl animate-scale-in overflow-y-auto rounded-t-3xl border border-line bg-tint outline-none sm:rounded-3xl md:grid-cols-2"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute right-4 top-4 z-10 rounded-full bg-surface/70 p-2 text-heading backdrop-blur transition-colors hover:bg-surface"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
          </svg>
        </button>

        <div className="relative aspect-square bg-raised md:aspect-auto md:min-h-[32rem]">
          <Image src={product.imageUrl} alt={product.name} fill sizes="(max-width: 768px) 100vw, 448px" className="object-cover" />
        </div>

        <div className="flex flex-col p-6 sm:p-8">
          <div className="flex gap-1.5">
            <ProductBadges createdAt={product.createdAt} stock={product.stock} />
          </div>
          <h2 id={`quick-view-${product.id}`} className="mt-4 text-2xl font-semibold leading-tight tracking-tight text-heading">
            {product.name}
          </h2>
          <p className="mt-2 font-mono text-xl text-heading">{formatPrice(product.price)}</p>
          <p className="mt-5 line-clamp-6 text-sm leading-relaxed text-body">{product.description}</p>

          <dl className="mt-6 divide-y divide-line border-y border-line">
            {specs.map((spec) => (
              <div key={spec.label} className="flex justify-between py-2.5 text-sm">
                <dt className="font-mono text-xs uppercase tracking-wider text-muted">{spec.label}</dt>
                <dd className="font-mono text-xs text-heading">{spec.value}</dd>
              </div>
            ))}
          </dl>

          {tags.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-1.5" aria-label="Tags">
              {tags.slice(0, 6).map((tag) => (
                <li key={tag} className="rounded-full border border-line px-2.5 py-1 font-mono text-[11px] text-muted">
                  #{tag}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-auto flex items-center gap-3 pt-8">
            <div className="flex items-center rounded-full border border-line" role="group" aria-label="Quantity">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={quantity <= 1 || isOutOfStock}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="h-11 w-11 rounded-full text-heading transition-colors hover:bg-raised disabled:opacity-30"
              >
                −
              </button>
              <span className="w-8 text-center font-mono text-sm text-heading">{quantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={quantity >= product.stock || isOutOfStock}
                onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                className="h-11 w-11 rounded-full text-heading transition-colors hover:bg-raised disabled:opacity-30"
              >
                +
              </button>
            </div>
            <button type="button" onClick={handleAdd} disabled={isAdding || isOutOfStock} className="btn-primary h-11 flex-1">
              {isAdding ? "Adding…" : isOutOfStock ? "Sold out" : "Add to Cart"}
            </button>
          </div>

          <Link href={`/products/${product.id}`} className="mt-4 text-center text-xs text-muted underline-offset-4 hover:text-heading hover:underline">
            View full details
          </Link>
        </div>
      </div>
    </div>
  );
}
