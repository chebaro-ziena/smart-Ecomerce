/**
 * Errors a job processor throws to steer retry behaviour.
 * Anything else is treated as transient and retried with backoff.
 */

/** Retrying cannot help (bad input, missing record, misconfiguration). */
export class PermanentJobError extends Error {
  constructor(
    readonly code: string,
    message = code,
  ) {
    super(message);
    this.name = "PermanentJobError";
  }
}

/** Upstream asked us to slow down. The whole queue pauses; the attempt is not consumed. */
export class RateLimitedJobError extends Error {
  constructor(readonly retryAfterMs: number) {
    super(`rate limited for ${retryAfterMs}ms`);
    this.name = "RateLimitedJobError";
  }
}

export class JobTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`job exceeded ${timeoutMs}ms timeout`);
    this.name = "JobTimeoutError";
  }
}
