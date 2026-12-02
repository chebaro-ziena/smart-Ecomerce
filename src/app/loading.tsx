import { CatalogSkeleton } from "@/components/skeletons";

/** Route-level fallback while a page's first Suspense boundary resolves. */
export default function Loading() {
  return <CatalogSkeleton />;
}
