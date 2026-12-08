import { describe, expect, it } from "vitest";
import { classifyStock } from "@/jobs/inventory/check-stock-levels";
import { receiptNumberFor } from "@/jobs/payment/generate-receipt";
import { sanitizeFailureReason } from "@/lib/services/job-monitor.service";
import { redact } from "@/lib/observability/log";

describe("stock classification", () => {
  it("flags out-of-stock and low-stock products only", () => {
    const alerts = classifyStock(
      [
        { id: "a", name: "A", stock: 0 },
        { id: "b", name: "B", stock: 3 },
        { id: "c", name: "C", stock: 50 },
      ],
      5,
    );
    expect(alerts.map((alert) => [alert.productId, alert.level])).toEqual([
      ["a", "out_of_stock"],
      ["b", "low_stock"],
    ]);
  });
});

describe("receipts", () => {
  it("derives the same receipt number on every retry", () => {
    const paidAt = new Date("2026-12-07T10:00:00Z");
    expect(receiptNumberFor("clpayment1234567890", paidAt)).toBe(receiptNumberFor("clpayment1234567890", paidAt));
    expect(receiptNumberFor("clpayment1234567890", paidAt)).toBe("R-20261207-1234567890");
  });
});

describe("sensitive data protection", () => {
  it("redacts sensitive keys in log fields", () => {
    expect(redact({ email: "a@b.com", token: "t", nested: { password: "p", orderId: "o1" } })).toEqual({
      email: "[redacted]",
      token: "[redacted]",
      nested: { password: "[redacted]", orderId: "o1" },
    });
  });

  it("scrubs emails and token-like strings from failure reasons shown to admins", () => {
    const reason = sanitizeFailureReason(`send failed for jane@example.com with key ${"k".repeat(40)}\nstack trace`);
    expect(reason).toBe("send failed for [email] with key [redacted]");
  });
});
