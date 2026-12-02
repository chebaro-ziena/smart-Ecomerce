"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";

import { useToast } from "@/components/toast/ToastProvider";

export type CartItem = {
  id: string;
  productId: string;
  quantity: number;
  price: number;
  subtotal: number;
  product: { id: string; name: string; price: number; imageUrl: string; stock: number };
};

export type Cart = {
  id: string | null;
  items: CartItem[];
  itemCount: number;
  total: number;
};

const EMPTY_CART: Cart = { id: null, items: [], itemCount: 0, total: 0 };

type CartContextValue = {
  cart: Cart;
  isDrawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  /** Returns true when the item was added. */
  addItem: (productId: string, quantity?: number) => Promise<boolean>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  pendingItemId: string | null;
};

const CartContext = createContext<CartContextValue | null>(null);

async function readError(response: Response, fallback: string) {
  try {
    const data: { error?: string } = await response.json();
    return data.error ?? fallback;
  } catch {
    return fallback;
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  const showToast = useToast();
  const [authenticatedCart, setCart] = useState<Cart>(EMPTY_CART);
  // Signed-out visitors always see an empty cart, whatever was loaded before.
  const cart = status === "authenticated" ? authenticatedCart : EMPTY_CART;
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [pendingItemId, setPendingItemId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/orders/current", { cache: "no-store" });
    if (response.ok) setCart(await response.json());
  }, []);

  // Load the server cart once the session is known (setState happens in the fetch callback).
  useEffect(() => {
    if (status !== "authenticated") return;
    let isCancelled = false;
    fetch("/api/orders/current", { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<Cart>) : null))
      .then((data) => {
        if (data && !isCancelled) setCart(data);
      })
      .catch(() => undefined);
    return () => {
      isCancelled = true;
    };
  }, [status]);

  const addItem = useCallback(
    async (productId: string, quantity = 1) => {
      try {
        const response = await fetch("/api/orders/current", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId, quantity }),
        });

        if (!response.ok) {
          showToast(
            response.status === 401
              ? "Sign in to add items to your cart."
              : await readError(response, "Couldn't add that item."),
            "error",
          );
          return false;
        }

        setCart(await response.json());
        showToast("Added to cart");
        return true;
      } catch {
        showToast("Network error. Please try again.", "error");
        return false;
      }
    },
    [showToast],
  );

  const mutateItem = useCallback(
    async (itemId: string, init: RequestInit, successMessage: string) => {
      setPendingItemId(itemId);
      try {
        const response = await fetch(`/api/orders/items/${itemId}`, init);
        if (!response.ok) {
          showToast(await readError(response, "Couldn't update your cart."), "error");
          return;
        }
        await refresh();
        showToast(successMessage, "info");
      } catch {
        showToast("Network error. Please try again.", "error");
      } finally {
        setPendingItemId(null);
      }
    },
    [refresh, showToast],
  );

  const updateQuantity = useCallback(
    (itemId: string, quantity: number) =>
      mutateItem(
        itemId,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quantity }),
        },
        "Cart updated",
      ),
    [mutateItem],
  );

  const removeItem = useCallback(
    (itemId: string) => mutateItem(itemId, { method: "DELETE" }, "Item removed"),
    [mutateItem],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      isDrawerOpen,
      openDrawer: () => setIsDrawerOpen(true),
      closeDrawer: () => setIsDrawerOpen(false),
      addItem,
      updateQuantity,
      removeItem,
      pendingItemId,
    }),
    [cart, isDrawerOpen, addItem, updateQuantity, removeItem, pendingItemId],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside <CartProvider>");
  return context;
}
