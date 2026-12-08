export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type EmailProvider = {
  readonly name: string;
  send: (message: EmailMessage) => Promise<{ messageId: string }>;
};

/** Provider rejected the message permanently (bad address, auth misconfigured). */
export class EmailRejectedError extends Error {
  constructor(readonly reason: string) {
    super(`email rejected: ${reason}`);
    this.name = "EmailRejectedError";
  }
}
