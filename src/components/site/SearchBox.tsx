"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { formatPrice } from "@/lib/storefront.config";

type SearchResult = { id: string; name: string; price: number; imageUrl: string };

const DEBOUNCE_MS = 250;
const MAX_RESULTS = 6;

export default function SearchBox({ className = "" }: { className?: string }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return; // the panel stays hidden below 2 characters

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams({ search: term, limit: String(MAX_RESULTS) });
        const response = await fetch(`/api/products?${params}`, { signal: controller.signal });
        if (response.ok) {
          const data: { items: SearchResult[] } = await response.json();
          setResults(data.items);
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) console.error(error);
      } finally {
        setIsLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const showPanel = isOpen && query.trim().length >= 2;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <label className="sr-only" htmlFor={`${listId}-input`}>
        Search products
      </label>
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="m20 20-4-4" strokeLinecap="round" />
      </svg>
      <input
        id={`${listId}-input`}
        type="search"
        value={query}
        placeholder="Search products…"
        autoComplete="off"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        onFocus={() => setIsOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setIsOpen(true);
        }}
        onKeyDown={(event) => event.key === "Escape" && setIsOpen(false)}
        className="input pl-10"
      />

      {showPanel && (
        <div
          id={listId}
          className="absolute inset-x-0 top-full z-50 mt-2 animate-fade-in overflow-hidden rounded-2xl border border-line bg-tint shadow-2xl"
        >
          {isLoading && results.length === 0 ? (
            <p className="px-4 py-3 font-mono text-xs text-muted">Searching…</p>
          ) : results.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">No products match “{query.trim()}”.</p>
          ) : (
            <ul role="listbox">
              {results.map((result) => (
                <li key={result.id} role="option" aria-selected="false">
                  <Link
                    href={`/products/${result.id}`}
                    onClick={() => {
                      setIsOpen(false);
                      setQuery("");
                    }}
                    className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-raised"
                  >
                    <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-raised">
                      <Image src={result.imageUrl} alt="" fill sizes="40px" className="object-cover" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-heading">{result.name}</span>
                    <span className="font-mono text-xs text-muted">{formatPrice(result.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
