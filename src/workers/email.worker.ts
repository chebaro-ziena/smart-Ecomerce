import { createQueueWorker } from "./runtime";
import { sendVerification } from "@/jobs/email/send-verification";
import { sendAccountExistsNotice } from "@/jobs/email/send-account-exists";
import { sendOrderConfirmation } from "@/jobs/email/send-order-confirmation";
import { sendPaymentConfirmation } from "@/jobs/email/send-payment-confirmation";
import { sendAdminNotification } from "@/jobs/email/send-admin-notification";

export const createEmailWorker = () =>
  createQueueWorker("email", {
    "send-verification": sendVerification,
    "send-account-exists-notice": sendAccountExistsNotice,
    "send-order-confirmation": sendOrderConfirmation,
    "send-payment-confirmation": sendPaymentConfirmation,
    "send-admin-notification": sendAdminNotification,
  });
