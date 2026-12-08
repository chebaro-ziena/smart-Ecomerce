import { createQueueWorker } from "./runtime";
import { handlePaymentSucceeded } from "@/jobs/payment/handle-payment-succeeded";
import { generateReceipt } from "@/jobs/payment/generate-receipt";
import { reconcilePendingPayments } from "@/jobs/payment/reconcile-pending";
import { reconcilePayment } from "@/jobs/payment/reconcile-payment";

export const createPaymentWorker = () =>
  createQueueWorker("payment", {
    "handle-payment-succeeded": handlePaymentSucceeded,
    "generate-receipt": generateReceipt,
    "reconcile-pending-payments": reconcilePendingPayments,
    "reconcile-payment": reconcilePayment,
  });
