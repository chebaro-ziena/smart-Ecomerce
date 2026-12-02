"use client";

// Client component: the "New" badge reads the current time, which a server prerender may not.
const NEW_PRODUCT_DAYS = 14;

export const isNewProduct = (createdAt?: string | Date) =>
  createdAt !== undefined &&
  Date.now() - new Date(createdAt).getTime() < NEW_PRODUCT_DAYS * 24 * 60 * 60 * 1000;

export function Badge({ children, accent = false }: { children: React.ReactNode; accent?: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider backdrop-blur ${
        accent ? "bg-primary/15 text-primary ring-1 ring-primary/30" : "bg-surface/80 text-muted ring-1 ring-line"
      }`}
    >
      {children}
    </span>
  );
}

/** "New" (created within 14 days) and stock-status badges. */
export function ProductBadges({ createdAt, stock }: { createdAt?: string | Date; stock: number }) {
  return (
    <>
      {isNewProduct(createdAt) && <Badge accent>New</Badge>}
      {stock <= 0 ? <Badge>Sold out</Badge> : <Badge accent>In stock</Badge>}
    </>
  );
}
