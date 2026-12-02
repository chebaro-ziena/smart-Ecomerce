"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOut, useSession } from "next-auth/react";

import { useCart } from "@/components/cart/CartProvider";
import Logo from "@/components/site/Logo";
import SearchBox from "@/components/site/SearchBox";

type NavCategory = { slug: string; name: string };

export default function Navbar({ categories }: { categories: NavCategory[] }) {
  const { data: session, status } = useSession();
  const { cart, openDrawer } = useCart();
  const pathname = usePathname();
  // The menu belongs to the page it was opened on, so navigating closes it.
  const [menuOpenedOn, setMenuOpenedOn] = useState<string | null>(null);
  const menuOpen = menuOpenedOn === pathname;

  const isSignedIn = status === "authenticated";
  const isAdmin = isSignedIn && session.user.role === "ADMIN";
  const links = [
    { href: "/shop", label: "All" },
    ...categories.map((category) => ({ href: `/shop?category=${category.slug}`, label: category.name })),
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-surface/70 backdrop-blur-xl backdrop-saturate-150">
      <div className="container-site flex h-16 items-center gap-6">
        <Logo />

        <nav aria-label="Categories" className="hidden xl:block">
          <ul className="flex items-center gap-6 text-sm text-muted">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="whitespace-nowrap transition-colors hover:text-heading">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <SearchBox className="ml-auto hidden w-full max-w-xs md:block" />

        <div className="ml-auto flex items-center gap-1 md:ml-0">
          {isAdmin && (
            <Link href="/admin" className="hidden rounded-full px-3 py-2 text-sm text-muted transition-colors hover:text-heading lg:inline-flex">
              Admin
            </Link>
          )}
          {isSignedIn ? (
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/" })}
              className="hidden rounded-full px-3 py-2 text-sm text-muted transition-colors hover:text-heading lg:inline-flex"
            >
              Sign out
            </button>
          ) : (
            <Link href="/login" className="rounded-full px-3 py-2 text-sm text-muted transition-colors hover:text-heading">
              Sign in
            </Link>
          )}

          <button
            type="button"
            onClick={openDrawer}
            aria-label={`Open cart, ${cart.itemCount} ${cart.itemCount === 1 ? "item" : "items"}`}
            className="relative rounded-full p-2.5 text-heading transition-colors hover:bg-raised"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 8h14l-1.2 12.1a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9L5 8Z" />
              <path d="M9 8V6a3 3 0 0 1 6 0v2" />
            </svg>
            {cart.itemCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 font-mono text-[10px] font-medium text-surface">
                {cart.itemCount > 99 ? "99+" : cart.itemCount}
              </span>
            )}
          </button>

          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpenedOn(menuOpen ? null : pathname)}
            className="rounded-full p-2.5 text-heading transition-colors hover:bg-raised xl:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d={menuOpen ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} />
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-menu" className="animate-fade-in border-t border-line xl:hidden">
          <div className="container-site space-y-4 py-5">
            <SearchBox className="md:hidden" />
            <ul className="grid grid-cols-2 gap-1 text-sm">
              {links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="block rounded-lg px-3 py-2.5 text-body transition-colors hover:bg-raised hover:text-heading">
                    {link.label}
                  </Link>
                </li>
              ))}
              {isAdmin && (
                <li>
                  <Link href="/admin" className="block rounded-lg px-3 py-2.5 text-body transition-colors hover:bg-raised hover:text-heading">
                    Admin
                  </Link>
                </li>
              )}
              {isSignedIn && (
                <li>
                  <button
                    type="button"
                    onClick={() => signOut({ callbackUrl: "/" })}
                    className="block w-full rounded-lg px-3 py-2.5 text-left text-body transition-colors hover:bg-raised hover:text-heading"
                  >
                    Sign out
                  </button>
                </li>
              )}
            </ul>
          </div>
        </div>
      )}
    </header>
  );
}
