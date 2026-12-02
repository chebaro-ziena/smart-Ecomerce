import { Suspense } from "react";

import { PageSkeleton } from "@/components/skeletons";

/**
 * Older screens (cart, checkout, auth, payment, admin) were designed for a light
 * page. Until they are restyled for the dark theme, render them on a light
 * surface so their slate/gray text stays readable.
 *
 * These screens read the session (cookies) or search params at request time,
 * so they stream inside a Suspense boundary with a skeleton fallback.
 */
export default function LightSurface({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[60vh] bg-slate-50 text-slate-900 [color-scheme:light]">
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </div>
  );
}
