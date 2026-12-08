import { enqueue } from "./producer";

export const queuePaymentSucceeded = (paymentId: string) =>
  enqueue("payment", "handle-payment-succeeded", { paymentId }, { jobId: `payment-succeeded:${paymentId}` });

export const queueReceiptGeneration = (paymentId: string) =>
  enqueue("payment", "generate-receipt", { paymentId }, { jobId: `receipt:${paymentId}` });
