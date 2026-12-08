import type { EmailProvider } from "./provider";
import { createSmtpProvider } from "./smtp.provider";
import { createConsoleProvider } from "./console.provider";

let provider: EmailProvider | undefined;

/** EMAIL_PROVIDER = smtp | console (default console outside production). */
export const getEmailProvider = (): EmailProvider => {
  if (provider) return provider;
  const configured = process.env.EMAIL_PROVIDER ?? (process.env.NODE_ENV === "production" ? "smtp" : "console");
  if (configured === "smtp") provider = createSmtpProvider();
  else if (configured === "console") provider = createConsoleProvider();
  else throw new Error(`Unsupported EMAIL_PROVIDER "${configured}"`);
  return provider;
};

export const appUrl = () => (process.env.APP_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");

export type { EmailMessage, EmailProvider } from "./provider";
export { EmailRejectedError } from "./provider";
