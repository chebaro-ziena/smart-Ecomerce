import { EmailRejectedError, type EmailMessage, type EmailProvider } from "@/lib/email";
import { PermanentJobError } from "@/jobs/errors";

/** Sends and maps permanent provider rejections onto non-retryable job failures. */
export const deliver = async (provider: EmailProvider, message: EmailMessage) => {
  try {
    const { messageId } = await provider.send(message);
    return { provider: provider.name, messageId };
  } catch (error) {
    if (error instanceof EmailRejectedError) throw new PermanentJobError("EMAIL_REJECTED", error.reason);
    throw error;
  }
};
