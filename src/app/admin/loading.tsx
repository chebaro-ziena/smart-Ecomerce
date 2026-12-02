import { PageSkeleton } from "@/components/skeletons";

/**
 * Segment-level Suspense boundary: navigation shows this skeleton instantly
 * while the page's per-request data (session, orders, admin stats) streams in.
 */
export default function Loading() {
  return <PageSkeleton />;
}
