import { randomUUID } from "crypto";
import type { EmailProvider } from "./provider";
import { log } from "@/lib/observability/log";

/** Development provider: logs that a message was sent, plus the link for local testing. */
export const createConsoleProvider = (): EmailProvider => ({
  name: "console",
  send: async (message) => {
    const messageId = randomUUID();
    log.info("email (console provider)", { messageId, subject: message.subject });
    // Printed outside the redacting logger on purpose, dev only, so you can click the link.
    if (process.env.NODE_ENV !== "production") console.log(`\n--- email to ${message.to} ---\n${message.text}\n---\n`);
    return { messageId };
  },
});
