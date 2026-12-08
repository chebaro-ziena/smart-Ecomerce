import { getQueue } from "@/lib/queues/producer";
import type { JobName, QueueName } from "@/lib/queues/jobs.registry";
import { log } from "@/lib/observability/log";

type Schedule<Q extends QueueName> = { queue: Q; job: JobName<Q>; pattern: string };
type AnySchedule = { [Q in QueueName]: Schedule<Q> }[QueueName];

// Cron patterns are evaluated in UTC.
export const SCHEDULES: AnySchedule[] = [
  { queue: "maintenance", job: "cleanup-expired-verification-tokens", pattern: "0 * * * *" },
  { queue: "maintenance", job: "expire-unpaid-orders", pattern: "*/15 * * * *" },
  { queue: "payment", job: "reconcile-pending-payments", pattern: "*/10 * * * *" },
  { queue: "maintenance", job: "daily-sales-report", pattern: "0 5 * * *" },
  { queue: "inventory", job: "low-stock-report", pattern: "0 6 * * *" },
  { queue: "inventory", job: "inventory-consistency-check", pattern: "30 3 * * *" },
];

/**
 * upsertJobScheduler is idempotent: running several worker replicas (or
 * restarting) never creates duplicate schedules.
 */
export const registerSchedules = async () => {
  for (const schedule of SCHEDULES) {
    await getQueue(schedule.queue).upsertJobScheduler(
      `${schedule.queue}:${schedule.job}`,
      { pattern: schedule.pattern, tz: "UTC" },
      { name: schedule.job, data: {} },
    );
  }
  log.info("job schedules registered", { count: SCHEDULES.length });
};
