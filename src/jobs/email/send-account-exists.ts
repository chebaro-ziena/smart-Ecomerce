import { prisma } from "@/lib/prisma";
import { appUrl, getEmailProvider } from "@/lib/email";
import { accountExistsEmail } from "@/lib/email/templates";
import { PermanentJobError } from "@/jobs/errors";
import type { JobHandler } from "@/workers/runtime";
import { deliver } from "./deliver";

export const sendAccountExistsNotice: JobHandler<"email", "send-account-exists-notice"> = async ({ userId }) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user) throw new PermanentJobError("USER_NOT_FOUND");
  return deliver(getEmailProvider(), accountExistsEmail(user.email, `${appUrl()}/login`));
};
