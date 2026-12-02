import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";
import Navbar from "@/components/Navbar";
import Footer from "@/components/site/Footer";
import { BRAND_NAME } from "@/lib/storefront.config";
import { HeaderSkeleton } from "@/components/skeletons";
import { getCachedCategoryTiles } from "@/lib/services/catalog.cache";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${BRAND_NAME} — Electronics, Apparel, Home & Accessories`,
  description: "A curated multi-category store. Listings are written by AI from a single product photo.",
};

/** The header reads the pathname (dynamic for /products/[id]), so it streams in Suspense. */
async function Header() {
  let categories: { slug: string; name: string }[] = [];
  try {
    categories = (await getCachedCategoryTiles()).map(({ slug, name }) => ({ slug, name }));
  } catch (error) {
    console.error("Failed to load nav categories:", error);
  }
  return <Navbar categories={categories} />;
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="flex min-h-screen flex-col bg-surface font-sans text-body antialiased">
        <Providers>
          <Suspense fallback={<HeaderSkeleton />}>
            <Header />
          </Suspense>
          <main className="flex-1">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
