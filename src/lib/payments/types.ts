export type PaymentProviderName = "mock";

export type CreatePaymentInput = {
  orderId: string;
  amount: number;
  currency: string;
  customerEmail: string;
  /** Forwarded to the provider so a retried create never opens a second session. */
  idempotencyKey: string;
};

export type CreatePaymentResult = {
  provider: PaymentProviderName;
  providerPaymentId: string;
  checkoutUrl: string;
};

/** What the provider reports. "unknown" means the answer was ambiguous: never act on it. */
export type ProviderPaymentStatus = "pending" | "succeeded" | "failed" | "expired" | "unknown";

export type ProviderPaymentSnapshot = {
  status: ProviderPaymentStatus;
  amount: number | null;
  currency: string | null;
};

export type PaymentEventType = "payment.succeeded" | "payment.failed" | "payment.expired";

/** A provider event whose authenticity has already been established. */
export type VerifiedPaymentEvent = {
  provider: PaymentProviderName;
  eventId: string;
  type: PaymentEventType;
  providerPaymentId: string;
  amount: number;
  currency: string;
  occurredAt: Date;
  payloadHash: string;
};

export type PaymentProvider = {
  readonly name: PaymentProviderName;
  createSession: (input: CreatePaymentInput) => Promise<CreatePaymentResult>;
  checkoutUrlFor: (providerPaymentId: string) => string;
  retrieveStatus: (providerPaymentId: string) => Promise<ProviderPaymentSnapshot>;
  /** Throws InvalidWebhookSignatureError unless the payload is authentic and fresh. */
  verifyWebhook: (rawBody: string, headers: Headers) => VerifiedPaymentEvent;
};

export class InvalidWebhookSignatureError extends Error {
  constructor(readonly reason: string) {
    super("invalid webhook signature");
    this.name = "InvalidWebhookSignatureError";
  }
}
