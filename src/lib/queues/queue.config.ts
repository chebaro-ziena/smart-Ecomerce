import type { JobsOptions } from "bullmq";
import type { QueueName } from "./jobs.registry";

export type QueuePolicy = {
  /** Total attempts including the first one. */
  attempts: number;
  /** Base delay for exponential backoff: delay = base * 2^(attempt-1). */
  backoffMs: number;
  /** Hard per-job timeout enforced by the worker runtime. */
  timeoutMs: number;
  /** Parallel jobs per worker process. */
  concurrency: number;
  /** Optional throughput cap across all workers of this queue. */
  limiter?: { max: number; duration: number };
};

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

export const QUEUE_POLICIES: Record<QueueName, QueuePolicy> = {
  // Email providers fail transiently; retry for ~30 minutes in total.
  email: { attempts: 6, backoffMs: 30_000, timeoutMs: 30_000, concurrency: 5, limiter: { max: 20, duration: 1_000 } },
  // Payment jobs never charge anything; they only read/update local state
  // and query the provider, so retries are safe.
  payment: { attempts: 8, backoffMs: 15_000, timeoutMs: 60_000, concurrency: 3 },
  inventory: { attempts: 3, backoffMs: 10_000, timeoutMs: 60_000, concurrency: 2 },
  // Gemini rate limits are tight: low concurrency plus a queue-level limiter.
  ai: { attempts: 4, backoffMs: 20_000, timeoutMs: 90_000, concurrency: 2, limiter: { max: 10, duration: 60_000 } },
  maintenance: { attempts: 3, backoffMs: 60_000, timeoutMs: 5 * 60_000, concurrency: 1 },
};

export const defaultJobOptions = (queue: QueueName): JobsOptions => ({
  attempts: QUEUE_POLICIES[queue].attempts,
  backoff: { type: "exponential", delay: QUEUE_POLICIES[queue].backoffMs, jitter: 0.25 },
  // Keep a bounded history so Redis does not grow forever, but long enough
  // for admins to inspect failures.
  removeOnComplete: { age: DAY, count: 1_000 },
  removeOnFail: { age: 7 * DAY, count: 5_000 },
});

export const QUEUE_PREFIX = process.env.QUEUE_PREFIX ?? "smart-ecommerce";
