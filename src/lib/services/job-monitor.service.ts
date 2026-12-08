import { getQueue } from "@/lib/queues/producer";
import { QUEUE_NAMES, type QueueName } from "@/lib/queues/jobs.registry";

export type QueueOverview = {
  queue: QueueName;
  counts: { waiting: number; active: number; delayed: number; failed: number; completed: number };
};

export type FailedJobView = {
  queue: QueueName;
  id: string;
  name: string;
  attemptsMade: number;
  maxAttempts: number;
  reason: string;
  failedAt: string | null;
};

const MAX_REASON_LENGTH = 200;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const LONG_TOKEN = /[A-Za-z0-9_-]{32,}/g;

/**
 * Failure reasons are shown to admins only, but still scrubbed: first line,
 * truncated, emails and token-like strings removed. Payloads are never shown.
 */
export const sanitizeFailureReason = (reason: string | undefined) =>
  ((reason ?? "unknown").split("\n")[0] ?? "")
    .replace(EMAIL, "[email]")
    .replace(LONG_TOKEN, "[redacted]")
    .slice(0, MAX_REASON_LENGTH);

export const isQueueName = (value: string): value is QueueName => QUEUE_NAMES.some((queue) => queue === value);

export async function getQueueOverview(): Promise<QueueOverview[]> {
  return Promise.all(
    QUEUE_NAMES.map(async (queue) => {
      const counts = await getQueue(queue).getJobCounts("waiting", "active", "delayed", "failed", "completed");
      return {
        queue,
        counts: {
          waiting: counts.waiting ?? 0,
          active: counts.active ?? 0,
          delayed: counts.delayed ?? 0,
          failed: counts.failed ?? 0,
          completed: counts.completed ?? 0,
        },
      };
    }),
  );
}

export async function getFailedJobs(limitPerQueue = 25): Promise<FailedJobView[]> {
  const perQueue = await Promise.all(
    QUEUE_NAMES.map(async (queue) => {
      const jobs = await getQueue(queue).getFailed(0, limitPerQueue - 1);
      return jobs.map(
        (job): FailedJobView => ({
          queue,
          id: job.id ?? "",
          name: job.name,
          attemptsMade: job.attemptsMade,
          maxAttempts: job.opts.attempts ?? 1,
          reason: sanitizeFailureReason(job.failedReason),
          failedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
        }),
      );
    }),
  );
  return perQueue.flat().sort((a, b) => (b.failedAt ?? "").localeCompare(a.failedAt ?? ""));
}

export async function retryFailedJob(queue: QueueName, jobId: string): Promise<"retried" | "not_found" | "not_failed"> {
  const job = await getQueue(queue).getJob(jobId);
  if (!job) return "not_found";
  if (!(await job.isFailed())) return "not_failed";
  await job.retry("failed");
  return "retried";
}
