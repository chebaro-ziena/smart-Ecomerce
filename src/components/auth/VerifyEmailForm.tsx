"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { ResendVerificationForm } from "./ResendVerificationForm";

type VerifyStatus = "verified" | "expired" | "used" | "invalid";
type ViewState = { phase: "verifying" } | { phase: "done"; status: VerifyStatus; message: string } | { phase: "error" };

const isVerifyStatus = (value: unknown): value is VerifyStatus =>
  value === "verified" || value === "expired" || value === "used" || value === "invalid";

export const VerifyEmailForm = () => {
  const token = useSearchParams().get("token") ?? "";
  const { update } = useSession();
  const [state, setState] = useState<ViewState>({ phase: "verifying" });
  // Strict mode runs effects twice in dev; the token must be submitted once.
  const submitted = useRef(false);

  useEffect(() => {
    if (submitted.current) return;
    submitted.current = true;

    const verify = async () => {
      try {
        const response = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data: { status?: unknown; message?: unknown } = await response.json();
        if (!isVerifyStatus(data.status)) return setState({ phase: "error" });
        setState({ phase: "done", status: data.status, message: typeof data.message === "string" ? data.message : "" });
        // Refresh the JWT so checkout unlocks without signing in again.
        if (data.status === "verified") await update();
      } catch {
        setState({ phase: "error" });
      }
    };
    void verify();
  }, [token, update]);

  if (state.phase === "verifying") return <p className="text-sm text-gray-600">Verifying your email…</p>;
  if (state.phase === "error") return <p className="text-sm text-red-600">Something went wrong. Please try again.</p>;

  return (
    <div className="space-y-4">
      <p className={state.status === "verified" ? "text-sm text-green-700" : "text-sm text-red-600"}>{state.message}</p>
      {state.status === "verified" ? (
        <Link href="/shop" className="inline-block rounded-md bg-black px-4 py-2 text-white">
          Continue shopping
        </Link>
      ) : (
        <ResendVerificationForm />
      )}
    </div>
  );
};
