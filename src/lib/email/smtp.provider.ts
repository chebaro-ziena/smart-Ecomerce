import nodemailer, { type Transporter } from "nodemailer";
import { EmailRejectedError, type EmailProvider } from "./provider";

type SmtpConfig = { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string };

const readSmtpConfig = (): SmtpConfig => {
  const host = process.env.SMTP_HOST;
  const from = process.env.EMAIL_FROM;
  if (!host || !from) throw new Error("SMTP_HOST and EMAIL_FROM must be set when EMAIL_PROVIDER=smtp");
  return {
    host,
    from,
    port: Number(process.env.SMTP_PORT ?? "587"),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER || undefined,
    pass: process.env.SMTP_PASSWORD || undefined,
  };
};

// 5xx SMTP replies are permanent; 4xx and network errors are transient.
const isPermanentSmtpError = (error: unknown) =>
  typeof error === "object" && error !== null && "responseCode" in error &&
  typeof error.responseCode === "number" && error.responseCode >= 500;

export const createSmtpProvider = (): EmailProvider => {
  const config = readSmtpConfig();
  const transporter: Transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return {
    name: "smtp",
    send: async (message) => {
      try {
        const info = await transporter.sendMail({ from: config.from, ...message });
        return { messageId: String(info.messageId) };
      } catch (error) {
        if (isPermanentSmtpError(error)) throw new EmailRejectedError("smtp_permanent_failure");
        throw error;
      }
    },
  };
};
