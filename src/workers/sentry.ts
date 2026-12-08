import * as Sentry from "@sentry/node";

/** Workers run outside Next.js, so they initialise @sentry/node directly. */
export const initWorkerSentry = () => {
  const dsn = process.env.SENTRY_DSN;
  Sentry.init({
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    tracesSampleRate: Number(process.env.SENTRY_WORKER_TRACES_SAMPLE_RATE ?? "0.2"),
    initialScope: { tags: { component: "worker" } },
  });
};

export const flushSentry = (timeoutMs = 5_000) => Sentry.flush(timeoutMs);
