import { ResendVerificationForm } from "@/components/auth/ResendVerificationForm";

export default function VerifyEmailPendingPage() {
  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <div className="rounded-lg border p-6 shadow-sm">
        <h1 className="mb-2 text-2xl font-bold">Check your inbox</h1>
        <p className="mb-6 text-sm text-gray-600">
          We sent you a verification link. It expires in 30 minutes. You need a verified email address to check out.
        </p>
        <ResendVerificationForm />
      </div>
    </main>
  );
}
