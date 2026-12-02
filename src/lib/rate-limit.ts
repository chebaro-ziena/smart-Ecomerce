
import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";
import { NextResponse } from "next/server";

const isLocalRedis = /localhost|127\.0\.0\.1|redis-http/.test(
  process.env.UPSTASH_REDIS_REST_URL ?? "",
);

// @upstash/ratelimit Lua scripts start with `#!lua flags=allow-key-locking`,
// an Upstash-only flag that plain Redis rejects. Against local Redis we strip
// the shebang. evalsha then misses (hash differs) and ratelimit falls back to
// eval with the stripped script.
const withLocalScriptFix = (client: Redis): Redis =>
  new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === "eval") {
        return (script: string, keys: string[], args: unknown[]) =>
          target.eval(script.replace(/^#!lua[^\n]*\n/, ""), keys, args);
      }
      return Reflect.get(target, prop, receiver);
    },
  });

const redis = isLocalRedis
  ? withLocalScriptFix(Redis.fromEnv())
  : Redis.fromEnv();

export const rateLimiters = {   

  aiAnalyzer: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, "1 m"),
    prefix: "smart-ecommerce:ai-analyzer",
  }),

  checkout: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(10, "1 m"),
    prefix: "smart-ecommerce:checkout",
  }),

  payment: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, "1 m"),
    prefix: "smart-ecommerce:payment",
  }),

  cart: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(30, "1 m"),
    prefix: "smart-ecommerce:cart",
  }),

  mockPayment: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, "1 m"),
    prefix: "smart-ecommerce:mock-payment",
  }),
};

export async function enforceRateLimit(
  limiter: Ratelimit,
  identifier: string,
) {
  const result = await limiter.limit(identifier);

  if (result.success) {
    return null;
  }

  const retryAfter = Math.max(
    1,
    Math.ceil((result.reset - Date.now()) / 1000),
  );

  return NextResponse.json(
    {
      error: "Too many requests. Please try again later.",
      retryAfter,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfter),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": String(result.remaining),
      },
    },
  );
}
