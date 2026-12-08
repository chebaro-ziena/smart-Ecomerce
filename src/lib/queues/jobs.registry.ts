import { z } from "zod";

/**
 * Single source of truth for every queue, its job names, and payload schemas.
 *
 * Payloads carry IDs only. Customer data, raw tokens and payment details are
 * loaded from PostgreSQL by the processor, so Redis never holds PII or secrets.
 */
const id = z.string().min(1).max(64);
const empty = z.object({}).strict();

export const JOB_REGISTRY = {
  email: {
    "send-verification": z.object({ userId: id }).strict(),
    "send-account-exists-notice": z.object({ userId: id }).strict(),
    "send-order-confirmation": z.object({ orderId: id }).strict(),
    "send-payment-confirmation": z.object({ paymentId: id }).strict(),
    "send-admin-notification": z
      .object({
        subject: z.string().min(1).max(200),
        lines: z.array(z.string().max(500)).max(200),
      })
      .strict(),
  },
  payment: {
    "handle-payment-succeeded": z.object({ paymentId: id }).strict(),
    "generate-receipt": z.object({ paymentId: id }).strict(),
    "reconcile-pending-payments": empty,
    "reconcile-payment": z.object({ paymentId: id }).strict(),
  },
  inventory: {
    "check-stock-levels": z.object({ productIds: z.array(id).min(1).max(500) }).strict(),
    "inventory-consistency-check": empty,
    "low-stock-report": empty,
  },
  ai: {
    "analyze-product-image": z.object({ analysisJobId: id }).strict(),
  },
  maintenance: {
    "cleanup-expired-verification-tokens": empty,
    "expire-unpaid-orders": empty,
    "daily-sales-report": empty,
  },
} as const;

export type QueueName = keyof typeof JOB_REGISTRY;
export type JobName<Q extends QueueName> = keyof (typeof JOB_REGISTRY)[Q] & string;
type JobSchema<Q extends QueueName, N extends JobName<Q>> = (typeof JOB_REGISTRY)[Q][N];
export type JobPayload<Q extends QueueName, N extends JobName<Q>> =
  JobSchema<Q, N> extends z.ZodTypeAny ? z.infer<JobSchema<Q, N>> : never;

export const QUEUE_NAMES = Object.keys(JOB_REGISTRY) as QueueName[];

const hasOwn = <T extends object>(object: T, key: PropertyKey): key is keyof T =>
  Object.prototype.hasOwnProperty.call(object, key);

export const isJobName = <Q extends QueueName>(queue: Q, name: string): name is JobName<Q> =>
  hasOwn(JOB_REGISTRY[queue], name);

export const payloadSchemaFor = <Q extends QueueName, N extends JobName<Q>>(queue: Q, name: N): z.ZodType<JobPayload<Q, N>> =>
  JOB_REGISTRY[queue][name] as z.ZodType<JobPayload<Q, N>>;
