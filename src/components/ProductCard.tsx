"use client";

import Image from "next/image";
import { useCallback, useState } from "react";

import { ProductBadges } from "@/components/ProductBadge";
import QuickViewModal from "@/components/QuickViewModal";
import { useAddToCart } from "@/hooks/useAddToCart";
import { formatPrice } from "@/lib/storefront.config";

export interface ProductCardData {
  id: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  tags: string;
  stock: number;
  published: boolean;
  createdAt?: string | Date;
  category?: { name: string } | null;
}

export default function ProductCard({ product }: { product: ProductCardData }) {
  const { addToCart, isAdding } = useAddToCart(product.id);
  const [isQuickViewOpen, setIsQuickViewOpen] = useState(false);
  const isOutOfStock = product.stock <= 0;
  const closeQuickView = useCallback(() => setIsQuickViewOpen(false), []);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-tint transition-colors duration-300 hover:border-muted/50">
      <button
        type="button"
        onClick={() => setIsQuickViewOpen(true)}
        aria-label={`Quick view: ${product.name}`}
        className="relative block aspect-square overflow-hidden bg-raised text-left"
      >
        <Image
          src={product.imageUrl}
          alt=""
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          className="object-cover transition-transform duration-500 ease-soft group-hover:scale-105"
        />
        <span className="absolute left-3 top-3 flex gap-1.5">
          <ProductBadges createdAt={product.createdAt} stock={product.stock} />
        </span>
        <span className="absolute inset-x-3 bottom-3 translate-y-2 rounded-full bg-surface/80 py-2 text-center font-mono text-[11px] uppercase tracking-[0.15em] text-heading opacity-0 backdrop-blur transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          Quick view
        </span>
      </button>

      <div className="flex flex-1 flex-col p-4">
        {product.category?.name && (
          <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted">{product.category.name}</p>
        )}
        <h3 className="mt-1.5 line-clamp-2 text-[15px] font-medium leading-snug text-heading">
          <button type="button" onClick={() => setIsQuickViewOpen(true)} className="text-left hover:underline">
            {product.name}
          </button>
        </h3>

        <div className="mt-auto flex items-center justify-between pt-4">
          <span className="font-mono text-base text-heading">{formatPrice(product.price)}</span>
          <button
            type="button"
            onClick={() => addToCart()}
            disabled={isAdding || isOutOfStock}
            aria-label={`Add ${product.name} to cart`}
            className="flex h-9 items-center gap-1.5 rounded-full bg-heading px-3.5 text-xs font-semibold text-surface transition-colors hover:bg-primary disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted"
          >
            {isAdding ? "…" : isOutOfStock ? "Sold out" : "+ Add"}
          </button>
        </div>
      </div>

      {isQuickViewOpen && <QuickViewModal product={product} onClose={closeQuickView} />}
    </article>
  );
}

