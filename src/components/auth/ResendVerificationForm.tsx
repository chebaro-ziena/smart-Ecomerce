"use client";

import { useState, type FormEvent } from "react";
import { useSession } from "next-auth/react";

export const ResendVerificationForm = () => {
  const { status } = useSession();
  const signedIn = status === "authenticated";
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signedIn ? {} : { email }),
      });
      const data: { message?: unknown; error?: unknown } = await response.json();
      const text = data.message ?? data.error;
      setMessage(typeof text === "string" ? text : "Please try again later.");
    } catch {
      setMessage("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {!signedIn && (
        <input
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          className="w-full rounded-md border px-3 py-2"
        />
      )}
      <button type="submit" disabled={loading} className="w-full rounded-md bg-black px-4 py-2 text-white disabled:opacity-50">
        {loading ? "Sending…" : "Resend verification email"}
      </button>
      {message && <p className="text-sm text-gray-600">{message}</p>}
    </form>
  );
};
