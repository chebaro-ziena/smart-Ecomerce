import { enqueue } from "./producer";

// Verification emails are not deduplicated by business key: each request
// (register / resend) legitimately issues a fresh token. Resend is rate-limited
// at the API layer instead.
export const queueVerificationEmail = (userId: string) => enqueue("email", "send-verification", { userId });

export const queueAccountExistsNotice = (userId: string) =>
  enqueue("email", "send-account-exists-notice", { userId });

export const queueOrderConfirmationEmail = (orderId: string) =>
  enqueue("email", "send-order-confirmation", { orderId }, { jobId: `order-confirmation:${orderId}` });

export const queuePaymentConfirmationEmail = (paymentId: string) =>
  enqueue("email", "send-payment-confirmation", { paymentId }, { jobId: `payment-confirmation:${paymentId}` });

export const queueAdminNotification = (subject: string, lines: string[], dedupeKey?: string) =>
  enqueue("email", "send-admin-notification", { subject, lines }, { jobId: dedupeKey && `admin:${dedupeKey}` });
