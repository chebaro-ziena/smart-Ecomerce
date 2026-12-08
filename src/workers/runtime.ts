import { Worker, UnrecoverableError, RateLimitError, type Job } from "bullmq";
import * as Sentry from "@sentry/node";
import { createRedisConnection } from "@/lib/queues/redis";
import { QUEUE_POLICIES, QUEUE_PREFIX } from "@/lib/queues/queue.config";
import { isJobName, payloadSchemaFor, type JobName, type JobPayload, type QueueName } from "@/lib/queues/jobs.registry";
import { captureError, createLogger, type Logger } from "@/lib/observability/log";
import { JobTimeoutError, PermanentJobError, RateLimitedJobError } from "@/jobs/errors";

export type JobContext = {
  jobId: string;
  attempt: number;
  maxAttempts: number;
  log: Logger;
  /** Aborted when the job times out or the worker shuts down. */
  signal: AbortSignal;
};

export type JobHandler<Q extends QueueName, N extends JobName<Q>> = (
  payload: JobPayload<Q, N>,
  context: JobContext,
) => Promise<unknown>;

export type QueueHandlers<Q extends QueueName> = { [N in JobName<Q>]: JobHandler<Q, N> };

const withTimeout = async <T>(work: (signal: AbortSignal) => Promise<T>, timeoutMs: number, outer?: AbortSignal) => {
  const controller = new AbortController();
  const abortFromOuter = () => controller.abort(outer?.reason);
  outer?.addEventListener("abort", abortFromOuter, { once: true });

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new JobTimeoutError(timeoutMs);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });

  try {
    return await Promise.race([work(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", abortFromOuter);
  }
};

type ProcessDeps<Q extends QueueName> = {
  queue: Q;
  handlers: QueueHandlers<Q>;
  timeoutMs: number;
  pauseQueue: (ms: number) => Promise<void>;
  logger: Logger;
};

/**
 * Runs one job: validates its payload, enforces the timeout, and maps our
 * error types onto BullMQ semantics. Exported for unit tests.
 */
export const processJob = async <Q extends QueueName>(
  deps: ProcessDeps<Q>,
  job: Pick<Job, "id" | "name" | "data" | "attemptsMade" | "opts">,
  outerSignal?: AbortSignal,
): Promise<unknown> => {
  const { queue, handlers, timeoutMs } = deps;
  const attempt = job.attemptsMade + 1;
  const maxAttempts = job.opts.attempts ?? 1;
  const jobLog = deps.logger.child({ queue, job: job.name, jobId: job.id, attempt });

  if (!isJobName(queue, job.name)) {
    throw new UnrecoverableError(`unknown job name ${job.name}`);
  }
  const name = job.name;

  const parsed = payloadSchemaFor(queue, name).safeParse(job.data);
  if (!parsed.success) {
    throw new UnrecoverableError("invalid job payload");
  }

  const handler: JobHandler<Q, typeof name> = handlers[name];
  const startedAt = performance.now();

  try {
    const result = await Sentry.startSpan(
      { name: `${queue}/${name}`, op: "queue.process", attributes: { "messaging.message.retry.count": attempt - 1 } },
      () =>
        withTimeout(
          (signal) => handler(parsed.data, { jobId: job.id ?? "", attempt, maxAttempts, log: jobLog, signal }),
          timeoutMs,
          outerSignal,
        ),
    );
    jobLog.info("job completed", { durationMs: Math.round(performance.now() - startedAt) });
    return result;
  } catch (error) {
    const durationMs = Math.round(performance.now() - startedAt);

    if (error instanceof RateLimitedJobError) {
      jobLog.warn("job rate limited; pausing queue", { retryAfterMs: error.retryAfterMs });
      await deps.pauseQueue(error.retryAfterMs);
      throw new RateLimitError();
    }

    const permanent = error instanceof PermanentJobError;
    const finalAttempt = permanent || attempt >= maxAttempts;
    const errorCode = permanent ? error.code : error instanceof Error ? error.name : "UnknownError";

    jobLog[finalAttempt ? "error" : "warn"]("job attempt failed", { durationMs, errorCode, finalAttempt, error });

    // Only the final failure is an incident; intermediate retries are expected.
    if (finalAttempt) {
      captureError(error, {
        tags: { queue, job: name, errorCode },
        extra: { jobId: job.id, attempt, maxAttempts, durationMs },
      });
    }

    if (permanent) throw new UnrecoverableError(error.code);
    throw error;
  }
};

/** Creates a BullMQ worker with its own dedicated Redis connection. */
export const createQueueWorker = <Q extends QueueName>(queue: Q, handlers: QueueHandlers<Q>): Worker => {
  const policy = QUEUE_POLICIES[queue];
  const logger = createLogger({ component: "worker" });

  const worker: Worker = new Worker(
    queue,
    (job: Job, _token?: string, signal?: AbortSignal) =>
      processJob(
        { queue, handlers, timeoutMs: policy.timeoutMs, pauseQueue: (ms) => worker.rateLimit(ms), logger },
        job,
        signal,
      ),
    {
      connection: createRedisConnection("worker"),
      prefix: QUEUE_PREFIX,
      concurrency: policy.concurrency,
      limiter: policy.limiter,
      // Lock must outlive the timeout so a slow job is not double-processed.
      lockDuration: policy.timeoutMs + 30_000,
      autorun: false,
    },
  );

  worker.on("error", (error: Error) => {
    logger.error("worker error", { queue, error });
    captureError(error, { tags: { queue, component: "worker" } });
  });
  worker.on("stalled", (jobId: string) => logger.warn("job stalled; will be retried", { queue, jobId }));

  return worker;
};
