import { describe, expect, it } from "vitest";
import { signPayload, verifySignature, SIGNATURE_TOLERANCE_SECONDS } from "@/lib/payments/webhook-signature";
import { InvalidWebhookSignatureError } from "@/lib/payments/types";
import { buildMockWebhook, mockProvider, MOCK_SIGNATURE_HEADER } from "@/lib/payments/mock.provider";

const SECRET = "s".repeat(40);
const BODY = JSON.stringify({ id: "evt_1" });
const NOW = 1_800_000_000;

const reasonOf = (fn: () => void) => {
  try {
    fn();
    return "accepted";
  } catch (error) {
    return error instanceof InvalidWebhookSignatureError ? error.reason : "other_error";
  }
};

describe("webhook signature verification", () => {
  it("accepts an authentic, fresh payload", () => {
    expect(reasonOf(() => verifySignature(SECRET, BODY, signPayload(SECRET, BODY, NOW), NOW))).toBe("accepted");
  });

  it("rejects a tampered body", () => {
    const header = signPayload(SECRET, BODY, NOW);
    expect(reasonOf(() => verifySignature(SECRET, BODY.replace("evt_1", "evt_2"), header, NOW))).toBe("signature_mismatch");
  });

  it("rejects a payload signed with another secret", () => {
    expect(reasonOf(() => verifySignature(SECRET, BODY, signPayload("x".repeat(40), BODY, NOW), NOW))).toBe("signature_mismatch");
  });

  it("rejects replays outside the tolerance window", () => {
    const old = NOW - SIGNATURE_TOLERANCE_SECONDS - 1;
    expect(reasonOf(() => verifySignature(SECRET, BODY, signPayload(SECRET, BODY, old), NOW))).toBe("timestamp_out_of_tolerance");
  });

  it("rejects missing and malformed headers", () => {
    expect(reasonOf(() => verifySignature(SECRET, BODY, null, NOW))).toBe("missing_header");
    expect(reasonOf(() => verifySignature(SECRET, BODY, "garbage", NOW))).toBe("malformed_header");
    expect(reasonOf(() => verifySignature(SECRET, BODY, `t=${NOW},v1=zz`, NOW))).toBe("malformed_header");
  });
});

describe("mock provider webhooks", () => {
  const data = { providerPaymentId: "mock_1", amount: 49.99, currency: "USD" };

  it("round-trips a signed event into a verified event", () => {
    const { rawBody, headers } = buildMockWebhook("payment.succeeded", data);
    const event = mockProvider.verifyWebhook(rawBody, headers);

    expect(event).toMatchObject({ provider: "mock", type: "payment.succeeded", providerPaymentId: "mock_1", amount: 49.99 });
    expect(event.payloadHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects a forged status change (frontend cannot fake success)", () => {
    const { rawBody, headers } = buildMockWebhook("payment.failed", data);
    const forged = rawBody.replace("payment.failed", "payment.succeeded");
    expect(() => mockProvider.verifyWebhook(forged, headers)).toThrow(InvalidWebhookSignatureError);
  });

  it("rejects unsigned requests", () => {
    const { rawBody } = buildMockWebhook("payment.succeeded", data);
    expect(() => mockProvider.verifyWebhook(rawBody, new Headers())).toThrow(InvalidWebhookSignatureError);
    expect(() => mockProvider.verifyWebhook(rawBody, new Headers({ [MOCK_SIGNATURE_HEADER]: "t=1,v1=" + "0".repeat(64) }))).toThrow(
      InvalidWebhookSignatureError,
    );
  });
});
