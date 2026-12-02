"use client";

import { useState } from "react";

import { useCart } from "@/components/cart/CartProvider";

/** Per-button loading state on top of the shared cart; feedback is shown as a toast. */
export function useAddToCart(productId: string) {
  const { addItem } = useCart();
  const [isAdding, setIsAdding] = useState(false);

  async function addToCart(quantity = 1) {
    if (isAdding) return false;
    setIsAdding(true);
    try {
      return await addItem(productId, quantity);
    } finally {
      setIsAdding(false);
    }
  }

  return { addToCart, isAdding };
}
