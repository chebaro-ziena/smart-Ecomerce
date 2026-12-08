"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export const RetryJobButton = ({ queue, jobId }: { queue: string; jobId: string }) => {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");

  const retry = async () => {
    setState("busy");
    const response = await fetch("/api/admin/jobs/retry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queue, jobId }),
    }).catch(() => null);
    if (!response?.ok) return setState("error");
    setState("idle");
    router.refresh();
  };

  return (
    <button
      type="button"
      onClick={retry}
      disabled={state === "busy"}
      className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-white disabled:opacity-50"
    >
      {state === "busy" ? "Retrying…" : state === "error" ? "Failed, retry again" : "Retry"}
    </button>
  );
};
