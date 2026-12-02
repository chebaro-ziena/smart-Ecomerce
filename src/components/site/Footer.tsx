import Link from "next/link";
import { cacheLife } from "next/cache";

import Logo from "@/components/site/Logo";
import { BRAND_NAME } from "@/lib/storefront.config";

const FOOTER_LINKS = [
  { href: "/shop", label: "Catalog" },
  { href: "/cart", label: "Cart" },
  { href: "/login", label: "Account" },
] as const;

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="container-site flex flex-col gap-8 py-12 md:flex-row md:items-center md:justify-between">
        <div>
          <Logo />
          <p className="mt-2 max-w-sm text-sm text-muted">
            Electronics, apparel, home and accessories. Every listing written by AI from a single
            product photo.
          </p>
        </div>

        <nav aria-label="Footer">
          <ul className="flex gap-8 text-sm">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="text-muted transition-colors hover:text-heading">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-line">
        <p className="container-site py-5 font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
          © <CopyrightYear /> {BRAND_NAME}
        </p>
      </div>
    </footer>
  );
}

/** Reading the clock is not allowed in a prerender, so the year is a cached value refreshed daily. */
async function CopyrightYear() {
  "use cache";
  cacheLife("days");
  return <>{new Date().getFullYear()}</>;
}
