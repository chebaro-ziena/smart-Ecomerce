"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";

import { useCart, type CartItem } from "@/components/cart/CartProvider";
import { FREE_SHIPPING_THRESHOLD, formatPrice } from "@/lib/storefront.config";

export default function CartDrawer() {
  const { cart, isDrawerOpen, closeDrawer } = useCart();
  const { status } = useSession();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && closeDrawer();
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [isDrawerOpen, closeDrawer]);

  const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - cart.total);
  const progress = Math.min(100, (cart.total / FREE_SHIPPING_THRESHOLD) * 100);

  return (
    <div
      className={`fixed inset-0 z-50 transition-[visibility] duration-300 ${
        isDrawerOpen ? "visible" : "pointer-events-none invisible"
      }`}
      aria-hidden={!isDrawerOpen}
    >
      <div
        onClick={closeDrawer}
        className={`absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${
          isDrawerOpen ? "opacity-100" : "opacity-0"
        }`}
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        tabIndex={-1}
        className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-line bg-tint outline-none transition-transform duration-300 ease-soft ${
          isDrawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="flex items-center justify-between border-b border-line px-6 py-5">
          <h2 className="font-mono text-sm uppercase tracking-[0.2em] text-heading">
            Cart <span className="text-muted">({cart.itemCount})</span>
          </h2>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close cart"
            className="rounded-full p-2 text-muted transition-colors hover:bg-raised hover:text-heading"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {status !== "authenticated" ? (
          <EmptyState
            message="Sign in to see your cart."
            action={
              <Link href="/login" onClick={closeDrawer} className="btn-primary">
                Sign in
              </Link>
            }
          />
        ) : cart.items.length === 0 ? (
          <EmptyState
            message="Your cart is empty."
            action={
              <Link href="/#catalog" onClick={closeDrawer} className="btn-outline">
                Explore catalog
              </Link>
            }
          />
        ) : (
          <>
            <div className="border-b border-line px-6 py-4">
              <p className="text-sm text-body">
                {remaining > 0 ? (
                  <>
                    Add <span className="font-mono text-heading">{formatPrice(remaining)}</span> for free shipping
                  </>
                ) : (
                  <span className="text-primary">You&apos;ve unlocked free shipping</span>
                )}
              </p>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={FREE_SHIPPING_THRESHOLD}
                aria-valuenow={Math.min(cart.total, FREE_SHIPPING_THRESHOLD)}
                aria-label="Progress toward free shipping"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-500 ease-soft"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <ul className="flex-1 divide-y divide-line overflow-y-auto px-6">
              {cart.items.map((item) => (
                <CartLine key={item.id} item={item} />
              ))}
            </ul>

            <footer className="space-y-3 border-t border-line px-6 py-5 text-sm">
              <Row label="Subtotal" value={formatPrice(cart.total)} />
              <Row label="Estimated tax" value="At checkout" muted />
              <Row label="Shipping" value={remaining === 0 ? "Free" : "At checkout"} muted />
              <div className="flex items-baseline justify-between border-t border-line pt-3">
                <span className="font-medium text-heading">Total</span>
                <span className="font-mono text-lg text-heading">{formatPrice(cart.total)}</span>
              </div>
              <Link href="/checkout" onClick={closeDrawer} className="btn-primary w-full">
                Checkout
              </Link>
              <Link
                href="/cart"
                onClick={closeDrawer}
                className="block text-center text-xs text-muted transition-colors hover:text-heading"
              >
                View full cart
              </Link>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}

function CartLine({ item }: { item: CartItem }) {
  const { updateQuantity, removeItem, pendingItemId } = useCart();
  const isPending = pendingItemId === item.id;

  return (
    <li className={`flex gap-4 py-5 transition-opacity ${isPending ? "opacity-50" : ""}`}>
      <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-raised">
        <Image src={item.product.imageUrl} alt="" fill sizes="80px" className="object-cover" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <p className="line-clamp-2 text-sm font-medium text-heading">{item.product.name}</p>
          <p className="font-mono text-sm text-heading">{formatPrice(item.subtotal)}</p>
        </div>
        <p className="mt-1 font-mono text-xs text-muted">{formatPrice(item.price)} each</p>

        <div className="mt-auto flex items-center justify-between pt-3">
          <div className="flex items-center rounded-full border border-line" role="group" aria-label={`Quantity of ${item.product.name}`}>
            <StepButton
              label="Decrease quantity"
              disabled={isPending || item.quantity <= 1}
              onClick={() => updateQuantity(item.id, item.quantity - 1)}
            >
              −
            </StepButton>
            <span className="w-8 text-center font-mono text-sm text-heading">{item.quantity}</span>
            <StepButton
              label="Increase quantity"
              disabled={isPending || item.quantity >= item.product.stock}
              onClick={() => updateQuantity(item.id, item.quantity + 1)}
            >
              +
            </StepButton>
          </div>
          <button
            type="button"
            onClick={() => removeItem(item.id)}
            disabled={isPending}
            className="text-xs text-muted underline-offset-4 transition-colors hover:text-heading hover:underline disabled:opacity-50"
          >
            Remove
          </button>
        </div>
      </div>
    </li>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-8 w-8 rounded-full text-heading transition-colors hover:bg-raised disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function Row({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">{label}</span>
      <span className={`font-mono ${muted ? "text-muted" : "text-heading"}`}>{value}</span>
    </div>
  );
}

function EmptyState({ message, action }: { message: string; action: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
      <p className="text-body">{message}</p>
      {action}
    </div>
  );
}
