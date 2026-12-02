import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import AddToCartPanel from "@/components/AddToCartPanel";
import ProductCard from "@/components/ProductCard";
import SectionHeading from "@/components/site/SectionHeading";
import { ProductDetailSkeleton, ProductGridSkeleton } from "@/components/skeletons";
import { getCachedProduct, getCachedRelatedProducts } from "@/lib/services/catalog.cache";
import { BRAND_NAME } from "@/lib/storefront.config";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { id } = await props.params;
  const product = await getCachedProduct(id);
  return product
    ? { title: `${product.name} — ${BRAND_NAME}`, description: product.description.slice(0, 160) }
    : { title: `Product not found — ${BRAND_NAME}` };
}

/** The product id is request data, so the page body streams in behind a skeleton. */
export default function ProductPage(props: PageProps) {
  return (
    <Suspense fallback={<ProductDetailSkeleton />}>
      <ProductDetail params={props.params} />
    </Suspense>
  );
}

async function ProductDetail(props: PageProps) {
  const { id } = await props.params;
  const product = await getCachedProduct(id);
  if (!product) notFound();

  const tags = product.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

  return (
    <>
      <div className="container-site py-10 lg:py-14">
        <nav aria-label="Breadcrumb" className="text-sm text-body/70">
          <Link href="/" className="hover:text-primary">Home</Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <Link href="/shop" className="hover:text-primary">Shop</Link>
          {product.category && (
            <>
              <span className="mx-2" aria-hidden="true">/</span>
              <Link href={`/shop?category=${product.category.slug}`} className="hover:text-primary">
                {product.category.name}
              </Link>
            </>
          )}
        </nav>

        <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="relative aspect-[400/434] overflow-hidden rounded-3xl border border-line bg-tint">
            <Image
              src={product.imageUrl}
              alt={product.name}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
          </div>

          <div className="lg:py-6">
            {product.category && <p className="eyebrow">{product.category.name}</p>}
            <h1 className="mt-3 text-4xl font-extrabold leading-tight tracking-tight text-heading md:text-5xl">
              {product.name}
            </h1>
            <p className="mt-4 font-mono text-2xl text-heading">${product.price.toFixed(2)}</p>

            <p className="mt-6 whitespace-pre-line leading-relaxed text-body">{product.description}</p>

            <p className={`mt-6 text-sm font-medium ${product.stock > 0 ? "text-primary-dark" : "text-red-700"}`}>
              {product.stock > 0
                ? product.stock <= 5
                  ? `Only ${product.stock} left`
                  : "In stock, ready to ship"
                : "Currently sold out"}
            </p>

            <div className="mt-6 border-t border-line pt-6">
              <AddToCartPanel productId={product.id} stock={product.stock} />
            </div>


            {tags.length > 0 && (
              <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tags">
                {tags.map((tag) => (
                  <li key={tag} className="rounded-full bg-tint px-3 py-1 text-xs text-body">
                    {tag}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {product.categoryId && (
        <Suspense
          fallback={
            <div className="container-site pt-12 lg:pt-20">
              <ProductGridSkeleton count={4} />
            </div>
          }
        >
          <RelatedProducts productId={product.id} categoryId={product.categoryId} />
        </Suspense>
      )}
    </>
  );
}

async function RelatedProducts({ productId, categoryId }: { productId: string; categoryId: string }) {
  const related = await getCachedRelatedProducts(productId, categoryId);
  if (related.length === 0) return null;

  return (
    <section className="container-site pt-12 lg:pt-20">
      <SectionHeading title="Related Products" />
      <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        {related.map((item) => (
          <ProductCard key={item.id} product={item} />
        ))}
      </div>
    </section>
  );
}
