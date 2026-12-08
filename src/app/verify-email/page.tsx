import { Suspense } from "react";
import { VerifyEmailForm } from "@/components/auth/VerifyEmailForm";

export default function VerifyEmailPage() {
  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <div className="rounded-lg border p-6 shadow-sm">
        <h1 className="mb-4 text-2xl font-bold">Email verification</h1>
        <Suspense fallback={<p className="text-sm text-gray-600">Loading…</p>}>
          <VerifyEmailForm />
        </Suspense>
      </div>
    </main>
  );
}
