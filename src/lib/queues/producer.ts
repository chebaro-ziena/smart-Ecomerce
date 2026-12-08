import { Queue, type JobsOptions } from "bullmq";
import { getProducerConnection } from "./redis";
import { defaultJobOptions, QUEUE_PREFIX } from "./queue.config";
import { payloadSchemaFor, type JobName, type JobPayload, type QueueName } from "./jobs.registry";
import { log } from "@/lib/observability/log";

const globalForQueues = globalThis as unknown as { bullQueues?: Map<QueueName, Queue> };
const queues = (globalForQueues.bullQueues ??= new Map<QueueName, Queue>());

export const getQueue = (name: QueueName): Queue => {
  const existing = queues.get(name);
  if (existing) return existing;

  const queue = new Queue(name, {
    connection: getProducerConnection(),
    prefix: QUEUE_PREFIX,
    defaultJobOptions: defaultJobOptions(name),
  });
  queues.set(name, queue);
  return queue;
};

export type EnqueueOptions = {
  /**
   * Deterministic business key (e.g. `payment-succeeded:<paymentId>`).
   * BullMQ ignores an add() whose jobId already exists, so the same logical
   * work cannot be queued twice while the job is retained.
   */
  jobId?: string;
  delayMs?: number;
  priority?: number;
};

// BullMQ reserves ":" in custom job IDs.
const toSafeJobId = (jobId: string) => jobId.replaceAll(":", "_");

export const enqueue = async <Q extends QueueName, N extends JobName<Q>>(
  queue: Q,
  name: N,
  payload: JobPayload<Q, N>,
  options: EnqueueOptions = {},
): Promise<string> => {
  const data = payloadSchemaFor(queue, name).parse(payload);

  const jobOptions: JobsOptions = {
    jobId: options.jobId ? toSafeJobId(options.jobId) : undefined,
    delay: options.delayMs,
    priority: options.priority,
  };

  const job = await getQueue(queue).add(name, data, jobOptions);
  log.info("job enqueued", { queue, job: name, jobId: job.id });

  if (!job.id) throw new Error(`BullMQ returned no job id for ${queue}/${name}`);
  return job.id;
};

export const closeQueues = async () => {
  await Promise.allSettled([...queues.values()].map((queue) => queue.close()));
  queues.clear();
};
