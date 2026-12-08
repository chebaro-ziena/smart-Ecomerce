import { prisma } from "@/lib/prisma";
import { getEmailProvider } from "@/lib/email";
import { adminNotificationEmail } from "@/lib/email/templates";
import type { JobHandler } from "@/workers/runtime";
import { deliver } from "./deliver";

const adminRecipients = async (): Promise<string[]> => {
  const configured = (process.env.ADMIN_NOTIFICATION_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
  if (configured.length) return configured;

  const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { email: true } });
  return admins.map((admin) => admin.email);
};

export const sendAdminNotification: JobHandler<"email", "send-admin-notification"> = async ({ subject, lines }, context) => {
  const recipients = await adminRecipients();
  if (!recipients.length) {
    context.log.warn("no admin recipients configured; notification dropped");
    return { sent: 0 };
  }
  const provider = getEmailProvider();
  for (const to of recipients) await deliver(provider, adminNotificationEmail(to, subject, lines));
  return { sent: recipients.length };
};
