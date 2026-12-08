import { describe, expect, it, vi } from "vitest";
import { RateLimitError, UnrecoverableError } from "bullmq";

const sentryMock = vi.hoisted(() => ({
  captureException: vi.fn(),
  startSpan: vi.fn((_options: unknown, callback: () => unknown) => callback()),
}));
vi.mock("@sentry/node", () => sentryMock);

import { processJob, type QueueHandlers } from "@/workers/runtime";
import { JobTimeoutError, PermanentJobError, RateLimitedJobError } from "@/jobs/errors";
import { createLogger } from "@/lib/observability/log";

type AiHandlers = QueueHandlers<"ai">;

const makeJob = (overrides: { data?: unknown; attemptsMade?: number; name?: string } = {}) => ({
  id: "job-1",
  name: overrides.name ?? "analyze-product-image",
  data: overrides.data ?? { analysisJobId: "a1" },
  attemptsMade: overrides.attemptsMade ?? 0,
  opts: { attempts: 3 },
});

const run = (handler: AiHandlers["analyze-product-image"], job = makeJob(), timeoutMs = 1_000) => {
  const pauseQueue = vi.fn(async () => undefined);
  const promise = processJob(
    { queue: "ai", handlers: { "analyze-product-image": handler }, timeoutMs, pauseQueue, logger: createLogger() },
    job,
  );
  return { promise, pauseQueue };
};

describe("worker runtime", () => {
  it("passes the validated payload and attempt info to the handler", async () => {
    const handler = vi.fn(async () => "ok");
    const { promise } = run(handler, makeJob({ attemptsMade: 1 }));

    await expect(promise).resolves.toBe("ok");
    expect(handler).toHaveBeenCalledWith({ analysisJobId: "a1" }, expect.objectContaining({ attempt: 2, maxAttempts: 3 }));
  });

  it("fails invalid payloads permanently without calling the handler", async () => {
    const handler = vi.fn(async () => "ok");
    await expect(run(handler, makeJob({ data: { analysisJobId: 42 } })).promise).rejects.toBeInstanceOf(UnrecoverableError);
    expect(handler).not.toHaveBeenCalled();
  });

  it("fails unknown job names permanently", async () => {
    await expect(run(vi.fn(), makeJob({ name: "nope" })).promise).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it("rethrows transient errors so BullMQ retries, reporting to Sentry only on the final attempt", async () => {
    sentryMock.captureException.mockClear();
    const failing = vi.fn(async () => {
      throw new Error("ECONNRESET");
    });

    await expect(run(failing, makeJob({ attemptsMade: 0 })).promise).rejects.toThrow("ECONNRESET");
    expect(sentryMock.captureException).not.toHaveBeenCalled();

    await expect(run(failing, makeJob({ attemptsMade: 2 })).promise).rejects.toThrow("ECONNRESET");
    expect(sentryMock.captureException).toHaveBeenCalledOnce();
  });

  it("converts PermanentJobError into UnrecoverableError (no retries)", async () => {
    sentryMock.captureException.mockClear();
    const handler = vi.fn(async () => {
      throw new PermanentJobError("USER_NOT_FOUND");
    });
    await expect(run(handler).promise).rejects.toBeInstanceOf(UnrecoverableError);
    expect(sentryMock.captureException).toHaveBeenCalledOnce();
  });

  it("pauses the queue on upstream rate limits without consuming an attempt", async () => {
    const handler = vi.fn(async () => {
      throw new RateLimitedJobError(60_000);
    });
    const { promise, pauseQueue } = run(handler);
    await expect(promise).rejects.toBeInstanceOf(RateLimitError);
    expect(pauseQueue).toHaveBeenCalledWith(60_000);
  });

  it("times out slow jobs and aborts their signal", async () => {
    let aborted = false;
    const slow = vi.fn(
      (_payload: unknown, context: { signal: AbortSignal }) =>
        new Promise<string>((resolve) => {
          context.signal.addEventListener("abort", () => (aborted = true));
          setTimeout(() => resolve("late"), 500);
        }),
    );
    await expect(run(slow, makeJob(), 20).promise).rejects.toBeInstanceOf(JobTimeoutError);
    expect(aborted).toBe(true);
  });
});
