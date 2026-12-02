"use client";

import { useState } from "react";

const MAX_RESTOCK = 10_000;

type RestockControlProps = {
  productId: string;
  productName: string;
  onRestocked: (newStock: number) => void;
};

/** Inline "add N units" form for one product row in the admin table. */
export default function RestockControl({ productId, productName, onRestocked }: RestockControlProps) {
  const [quantity, setQuantity] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const amount = Number(quantity);
  const isValid = Number.isInteger(amount) && amount >= 1 && amount <= MAX_RESTOCK;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!isValid || isSaving) return;

    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/products/${productId}/restock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity: amount }),
      });
      const data: { product?: { stock: number }; error?: string } = await response.json();

      if (!response.ok || !data.product) {
        setMessage({ tone: "error", text: data.error ?? "Restock failed." });
        return;
      }

      onRestocked(data.product.stock);
      setQuantity("");
      setMessage({ tone: "ok", text: `+${amount} added` });
      setTimeout(() => setMessage(null), 2500);
    } catch {
      setMessage({ tone: "error", text: "Network error." });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <label htmlFor={`restock-${productId}`} className="sr-only">
          Units to add to {productName}
        </label>
        <input
          id={`restock-${productId}`}
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_RESTOCK}
          step={1}
          placeholder="+ qty"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          disabled={isSaving}
          className="w-20 rounded-md border border-slate-300 px-2 py-1 text-sm focus:border-brand-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!isValid || isSaving}
          className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSaving ? "Saving…" : "Restock"}
        </button>
      </div>
      {message && (
        <p
          role="status"
          className={`text-xs ${message.tone === "ok" ? "text-green-700" : "text-red-600"}`}
        >
          {message.text}
        </p>
      )}
    </form>
  );
}
