"use client";

import { useState } from "react";

import { useAddToCart } from "@/hooks/useAddToCart";

export default function AddToCartPanel({ productId, stock }: { productId: string; stock: number }) {
  const { addToCart, isAdding } = useAddToCart(productId);
  const [quantity, setQuantity] = useState(1);
  const isOutOfStock = stock <= 0;

  const changeQuantity = (delta: number) =>
    setQuantity((current) => Math.min(Math.max(1, current + delta), Math.max(1, stock)));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-full border border-line" role="group" aria-label="Quantity">
          <button
            type="button"
            onClick={() => changeQuantity(-1)}
            disabled={quantity <= 1 || isOutOfStock}
            aria-label="Decrease quantity"
            className="h-12 w-12 rounded-full text-lg text-heading transition-colors hover:bg-tint disabled:opacity-40"
          >
            −
          </button>
          <span className="w-8 text-center font-mono tabular-nums text-heading" aria-live="polite">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => changeQuantity(1)}
            disabled={quantity >= stock || isOutOfStock}
            aria-label="Increase quantity"
            className="h-12 w-12 rounded-full text-lg text-heading transition-colors hover:bg-tint disabled:opacity-40"
          >
            +
          </button>
        </div>

        <button
          type="button"
          onClick={() => addToCart(quantity)}
          disabled={isAdding || isOutOfStock}
          className="btn-primary h-12 flex-1 sm:flex-none sm:px-12"
        >
          {isAdding ? "Adding…" : isOutOfStock ? "Out of stock" : "Add to cart"}
        </button>
      </div>

    </div>
  );
}
