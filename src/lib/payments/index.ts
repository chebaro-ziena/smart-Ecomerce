import type { PaymentProvider, PaymentProviderName } from "./types";
import { mockProvider } from "./mock.provider";

const PROVIDERS: Record<PaymentProviderName, PaymentProvider> = { mock: mockProvider };

const isProviderName = (name: string): name is PaymentProviderName =>
  Object.prototype.hasOwnProperty.call(PROVIDERS, name);

export const DEFAULT_PROVIDER: PaymentProviderName = "mock";

export const getPaymentProvider = (name: string = DEFAULT_PROVIDER): PaymentProvider => {
  if (isProviderName(name)) return PROVIDERS[name];
  throw new Error(`Unknown payment provider "${name}"`);
};

/** How long a payment may stay PENDING before reconciliation asks the provider. */
export const PAYMENT_WINDOW_MS = Number(process.env.PAYMENT_WINDOW_MINUTES ?? "30") * 60_000;
