import * as Sentry from "@sentry/node";

type LogLevel = "debug" | "info" | "warn" | "error";

export type LogFields = Record<string, unknown>;

const LEVEL_RANK: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

// Keys whose values must never reach logs or Sentry extras.
const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|signature|card|cvv|cvc|api[-_]?key|email|phone|address/i;

const REDACTED = "[redacted]";
const MAX_DEPTH = 4;

export const redact = (value: unknown, depth = 0): unknown => {
  if (depth > MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value instanceof Error) return { name: value.name, message: value.message };
  if (typeof value !== "object" || value === null) return value;

  const result: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    result[key] = SENSITIVE_KEY.test(key) ? REDACTED : redact(inner, depth + 1);
  }
  return result;
};

const minimumLevel = (): LogLevel => {
  const configured = process.env.LOG_LEVEL;
  return configured === "debug" || configured === "info" || configured === "warn" || configured === "error"
    ? configured
    : "info";
};

const write = (level: LogLevel, message: string, fields: LogFields) => {
  if (LEVEL_RANK[level] < LEVEL_RANK[minimumLevel()]) return;

  const line = JSON.stringify({
    level,
    time: new Date().toISOString(),
    msg: message,
    ...(redact(fields) as LogFields),
  });

  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
};

export type Logger = {
  debug: (message: string, fields?: LogFields) => void;
  info: (message: string, fields?: LogFields) => void;
  warn: (message: string, fields?: LogFields) => void;
  error: (message: string, fields?: LogFields) => void;
  child: (fields: LogFields) => Logger;
};

export const createLogger = (baseFields: LogFields = {}): Logger => ({
  debug: (message, fields = {}) => write("debug", message, { ...baseFields, ...fields }),
  info: (message, fields = {}) => write("info", message, { ...baseFields, ...fields }),
  warn: (message, fields = {}) => write("warn", message, { ...baseFields, ...fields }),
  error: (message, fields = {}) => write("error", message, { ...baseFields, ...fields }),
  child: (fields) => createLogger({ ...baseFields, ...fields }),
});

export const log = createLogger();

type CaptureContext = {
  tags?: Record<string, string>;
  extra?: LogFields;
  level?: "warning" | "error";
};

/** Report to Sentry with redacted extras. Safe to call when Sentry is not initialised. */
export const captureError = (error: unknown, context: CaptureContext = {}) => {
  Sentry.captureException(error, {
    level: context.level ?? "error",
    tags: context.tags,
    extra: context.extra ? (redact(context.extra) as LogFields) : undefined,
  });
};
