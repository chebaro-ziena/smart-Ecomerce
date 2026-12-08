import IORedis, { type RedisOptions } from "ioredis";
import { log } from "@/lib/observability/log";

/**
 * BullMQ needs a real TCP Redis connection (ioredis). This is separate from
 * the Upstash REST client used for rate limiting.
 *
 * Roles:
 * - "producer": used by Next.js route handlers to enqueue. Fails fast so a
 *   Redis outage surfaces as an error instead of hanging a request.
 * - "worker": used by BullMQ workers; BullMQ requires
 *   maxRetriesPerRequest = null for blocking commands.
 */
export type RedisRole = "producer" | "worker";

const redisUrl = () => process.env.REDIS_URL ?? "redis://localhost:6379";

const optionsFor = (role: RedisRole): RedisOptions => ({
  maxRetriesPerRequest: role === "worker" ? null : 3,
  // Commands issued while the socket is still connecting must wait for it,
  // not fail. Producers stay fail-fast via commandTimeout instead.
  enableOfflineQueue: true,
  commandTimeout: role === "producer" ? 5_000 : undefined,
  enableReadyCheck: true,
  connectTimeout: 10_000,
  retryStrategy: (times) => Math.min(times * 500, 5_000),
});

const openConnections = new Set<IORedis>();

export const createRedisConnection = (role: RedisRole): IORedis => {
  const connection = new IORedis(redisUrl(), optionsFor(role));

  connection.on("error", (error: Error) => {
    log.warn("redis connection error", { role, error: error.message });
  });

  openConnections.add(connection);
  connection.on("end", () => openConnections.delete(connection));
  return connection;
};

const globalForRedis = globalThis as unknown as { bullProducerRedis?: IORedis };

/** One shared producer connection per process (survives Next.js dev HMR). */
export const getProducerConnection = (): IORedis => {
  if (!globalForRedis.bullProducerRedis) {
    globalForRedis.bullProducerRedis = createRedisConnection("producer");
  }
  return globalForRedis.bullProducerRedis;
};

export const closeAllRedisConnections = async () => {
  await Promise.allSettled([...openConnections].map((connection) => connection.quit()));
  openConnections.clear();
  globalForRedis.bullProducerRedis = undefined;
};
