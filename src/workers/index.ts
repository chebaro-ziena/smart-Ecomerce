import type { Worker } from "bullmq";
import { initWorkerSentry, flushSentry } from "./sentry";
import { registerSchedules } from "./schedules";
import { createEmailWorker } from "./email.worker";
import { createPaymentWorker } from "./payment.worker";
import { createInventoryWorker } from "./inventory.worker";
import { createAiWorker } from "./ai.worker";
import { createMaintenanceWorker } from "./maintenance.worker";
import { closeQueues } from "@/lib/queues/producer";
import { closeAllRedisConnections } from "@/lib/queues/redis";
import { prisma } from "@/lib/prisma";
import { captureError, log } from "@/lib/observability/log";
import { QUEUE_NAMES, type QueueName } from "@/lib/queues/jobs.registry";

const FACTORIES: Record<QueueName, () => Worker> = {
  email: createEmailWorker,
  payment: createPaymentWorker,
  inventory: createInventoryWorker,
  ai: createAiWorker,
  maintenance: createMaintenanceWorker,
};

/** WORKER_QUEUES=email,payment lets you scale queues as separate processes. */
const selectedQueues = (): QueueName[] => {
  const configured = process.env.WORKER_QUEUES?.split(",").map((name) => name.trim()).filter(Boolean);
  if (!configured?.length) return QUEUE_NAMES;
  const unknown = configured.filter((name) => !QUEUE_NAMES.some((queue) => queue === name));
  if (unknown.length) throw new Error(`Unknown queues in WORKER_QUEUES: ${unknown.join(", ")}`);
  return QUEUE_NAMES.filter((queue) => configured.includes(queue));
};

const SHUTDOWN_TIMEOUT_MS = 30_000;

const main = async () => {
  initWorkerSentry();
  const queues = selectedQueues();
  const workers = queues.map((queue) => FACTORIES[queue]());

  if (process.env.WORKER_SKIP_SCHEDULES !== "true") await registerSchedules();
  workers.forEach((worker) => void worker.run());
  log.info("workers started", { queues });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info("shutting down workers", { signal });

    const forceExit = setTimeout(() => {
      log.error("graceful shutdown timed out; forcing exit");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    // close() waits for in-flight jobs to finish and stops fetching new ones.
    await Promise.allSettled(workers.map((worker) => worker.close()));
    await closeQueues();
    await closeAllRedisConnections();
    await prisma.$disconnect();
    await flushSentry();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => captureError(reason, { tags: { component: "worker" } }));
};

main().catch(async (error: unknown) => {
  log.error("worker failed to start", { error });
  captureError(error, { tags: { component: "worker", phase: "startup" } });
  await flushSentry();
  process.exit(1);
});
