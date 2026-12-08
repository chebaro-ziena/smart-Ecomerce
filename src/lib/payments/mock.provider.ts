import { randomUUID } from "crypto";
import { z } from "zod";
import { getProducerConnection } from "@/lib/queues/redis";
import { hashPayload, signPayload, verifySignature } from "./webhook-signature";
import {
  InvalidWebhookSignatureError,
  type PaymentEventType,
  type PaymentProvider,
  type ProviderPaymentStatus,
} from "./types";

/**
 * Simulated payment provider for development and tests.
 *
 * It keeps its own state (in Redis, as a real provider would on its servers)
 * and reports outcomes only through HMAC-signed webhooks, so the merchant code
 * path is identical to a real integration. No money moves.
 */
export const MOCK_SIGNATURE_HEADER = "x-mock-signature";

const STATE_TTL_SECONDS = 7 * 24 * 60 * 60;
const stateKey = (providerPaymentId: string) => `mock-provider:payment:${providerPaymentId}`;
const idempotencyKeyFor = (key: string) => `mock-provider:idempotency:${key}`;

const webhookSecret = () => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || secret.length < 32) throw new Error("PAYMENT_WEBHOOK_SECRET must be set (at least 32 characters)");
  return secret;
};

const storedStateSchema = z.object({
  status: z.enum(["pending", "succeeded", "failed", "expired"]),
  amount: z.number(),
  currency: z.string(),
});
type StoredState = z.infer<typeof storedStateSchema>;

const webhookBodySchema = z.object({
  id: z.string().min(1).max(128),
  type: z.enum(["payment.succeeded", "payment.failed", "payment.expired"]),
  created: z.number().int(),
  data: z.object({
    providerPaymentId: z.string().min(1).max(128),
    amount: z.number().nonnegative(),
    currency: z.string().length(3),
  }),
});

const readState = async (providerPaymentId: string): Promise<StoredState | null> => {
  const raw = await getProducerConnection().get(stateKey(providerPaymentId));
  if (!raw) return null;
  const parsed = storedStateSchema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
};

const writeState = (providerPaymentId: string, state: StoredState) =>
  getProducerConnection().set(stateKey(providerPaymentId), JSON.stringify(state), "EX", STATE_TTL_SECONDS);

export const mockProvider: PaymentProvider = {
  name: "mock",

  checkoutUrlFor: (providerPaymentId) => `/payment/mock/${providerPaymentId}`,

  createSession: async (input) => {
    const redis = getProducerConnection();
    // Provider-side idempotency: the same key always yields the same session.
    const candidate = `mock_${randomUUID()}`;
    const claimed = await redis.set(idempotencyKeyFor(input.idempotencyKey), candidate, "EX", STATE_TTL_SECONDS, "NX");
    const providerPaymentId = claimed ? candidate : await redis.get(idempotencyKeyFor(input.idempotencyKey));
    if (!providerPaymentId) throw new Error("mock provider idempotency record vanished");

    if (claimed) await writeState(providerPaymentId, { status: "pending", amount: input.amount, currency: input.currency });

    return { provider: "mock", providerPaymentId, checkoutUrl: mockProvider.checkoutUrlFor(providerPaymentId) };
  },

  retrieveStatus: async (providerPaymentId) => {
    const state = await readState(providerPaymentId);
    if (!state) return { status: "unknown", amount: null, currency: null };
    return state;
  },

  verifyWebhook: (rawBody, headers) => {
    verifySignature(webhookSecret(), rawBody, headers.get(MOCK_SIGNATURE_HEADER));

    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      throw new InvalidWebhookSignatureError("malformed_body");
    }
    const parsed = webhookBodySchema.safeParse(json);
    if (!parsed.success) throw new InvalidWebhookSignatureError("malformed_body");

    return {
      provider: "mock",
      eventId: parsed.data.id,
      type: parsed.data.type,
      providerPaymentId: parsed.data.data.providerPaymentId,
      amount: parsed.data.data.amount,
      currency: parsed.data.data.currency,
      occurredAt: new Date(parsed.data.created * 1000),
      payloadHash: hashPayload(rawBody),
    };
  },
};

const STATUS_BY_EVENT: Record<PaymentEventType, Exclude<ProviderPaymentStatus, "pending" | "unknown">> = {
  "payment.succeeded": "succeeded",
  "payment.failed": "failed",
  "payment.expired": "expired",
};

/** Builds a signed webhook exactly as the simulated provider would send it. */
export const buildMockWebhook = (
  type: PaymentEventType,
  data: { providerPaymentId: string; amount: number; currency: string },
  now = new Date(),
) => {
  const created = Math.floor(now.getTime() / 1000);
  const rawBody = JSON.stringify({ id: `evt_${randomUUID()}`, type, created, data });
  const headers = new Headers({ [MOCK_SIGNATURE_HEADER]: signPayload(webhookSecret(), rawBody, created) });
  return { rawBody, headers };
};

/**
 * Simulates the shopper finishing (or abandoning) the hosted checkout:
 * the provider records the outcome, then emits a signed webhook.
 */
export const simulateMockCheckout = async (providerPaymentId: string, outcome: "success" | "failure") => {
  const state = await readState(providerPaymentId);
  if (!state) throw new Error("PAYMENT_NOT_FOUND");
  if (state.status !== "pending") return null;

  const type: PaymentEventType = outcome === "success" ? "payment.succeeded" : "payment.failed";
  await writeState(providerPaymentId, { ...state, status: STATUS_BY_EVENT[type] });
  return buildMockWebhook(type, { providerPaymentId, amount: state.amount, currency: state.currency });
};

export const mockPaymentsEnabled = () =>
  process.env.NODE_ENV !== "production" || process.env.MOCK_PAYMENTS_ENABLED === "true";
