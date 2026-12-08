import type { EmailMessage } from "./provider";

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const layout = (title: string, bodyHtml: string) =>
  `<!doctype html><html><body style="font-family:system-ui,sans-serif;max-width:560px;margin:auto;padding:24px;color:#111">` +
  `<h2>${escapeHtml(title)}</h2>${bodyHtml}<p style="color:#666;font-size:12px">Smart E-Commerce</p></body></html>`;

const button = (href: string, label: string) =>
  `<p><a href="${escapeHtml(href)}" style="background:#111;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${escapeHtml(label)}</a></p>`;

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);

export const verificationEmail = (to: string, name: string | null, link: string, ttlMinutes: number): EmailMessage => ({
  to,
  subject: "Verify your email address",
  text: `Hi ${name ?? "there"},\n\nConfirm your email address by opening this link within ${ttlMinutes} minutes:\n${link}\n\nIf you did not create an account, ignore this email.`,
  html: layout(
    "Verify your email address",
    `<p>Hi ${escapeHtml(name ?? "there")},</p><p>Confirm your email address. This link expires in ${ttlMinutes} minutes.</p>` +
      button(link, "Verify email") +
      `<p>If you did not create an account, ignore this email.</p>`,
  ),
});

export const accountExistsEmail = (to: string, loginUrl: string): EmailMessage => ({
  to,
  subject: "Someone tried to register with your email",
  text: `Someone tried to create an account with this email address, but you already have one.\nSign in here: ${loginUrl}\n\nIf this wasn't you, you can ignore this email.`,
  html: layout(
    "You already have an account",
    `<p>Someone tried to create an account with this email address, but you already have one.</p>` +
      button(loginUrl, "Sign in") +
      `<p>If this wasn't you, you can ignore this email.</p>`,
  ),
});

export type OrderLine = { name: string; quantity: number; price: number };

const linesText = (lines: OrderLine[], currency: string) =>
  lines.map((line) => `- ${line.name} x${line.quantity}: ${money(line.price * line.quantity, currency)}`).join("\n");

const linesHtml = (lines: OrderLine[], currency: string) =>
  `<ul>${lines.map((line) => `<li>${escapeHtml(line.name)} &times; ${line.quantity}: ${money(line.price * line.quantity, currency)}</li>`).join("")}</ul>`;

export const orderConfirmationEmail = (
  to: string,
  order: { id: string; total: number; currency: string; lines: OrderLine[] },
  orderUrl: string,
): EmailMessage => ({
  to,
  subject: `Order confirmed #${order.id.slice(-8)}`,
  text: `Thanks for your order!\n\n${linesText(order.lines, order.currency)}\n\nTotal: ${money(order.total, order.currency)}\n${orderUrl}`,
  html: layout(
    "Your order is confirmed",
    `${linesHtml(order.lines, order.currency)}<p><strong>Total: ${money(order.total, order.currency)}</strong></p>` + button(orderUrl, "View order"),
  ),
});

export const paymentConfirmationEmail = (
  to: string,
  payment: { amount: number; currency: string; receiptNumber: string | null },
): EmailMessage => ({
  to,
  subject: "Payment received",
  text: `We received your payment of ${money(payment.amount, payment.currency)}.${payment.receiptNumber ? `\nReceipt: ${payment.receiptNumber}` : ""}`,
  html: layout(
    "Payment received",
    `<p>We received your payment of <strong>${money(payment.amount, payment.currency)}</strong>.</p>` +
      (payment.receiptNumber ? `<p>Receipt number: ${escapeHtml(payment.receiptNumber)}</p>` : ""),
  ),
});

export const adminNotificationEmail = (to: string, subject: string, lines: string[]): EmailMessage => ({
  to,
  subject: `[Admin] ${subject}`,
  text: lines.join("\n"),
  html: layout(subject, `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`),
});
