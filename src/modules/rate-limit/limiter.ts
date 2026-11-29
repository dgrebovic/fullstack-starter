import { lt, sql } from "drizzle-orm";

import { env } from "~/env";
import { db } from "~/server/db";
import { appRateLimit } from "./schema";

export type LimitResult = {
  allowed: boolean;
  count: number;
  limit: number;
  /** Sekunde do resetovanja prozora. */
  retryAfter: number;
};

export interface Limiter {
  hit(key: string, limit: number, windowSec: number): Promise<LimitResult>;
  reset(key?: string): Promise<void>;
}

/** Fiksni prozor u memoriji procesa. Za jednu instancu i testove. */
export function createMemoryLimiter(now: () => number = Date.now): Limiter {
  const buckets = new Map<string, { count: number; start: number }>();
  return {
    async hit(key, limit, windowSec) {
      const t = now();
      const windowMs = windowSec * 1000;
      let b = buckets.get(key);
      if (!b || t - b.start >= windowMs) {
        b = { count: 0, start: t };
        buckets.set(key, b);
      }
      b.count += 1;
      // Povremeno čišćenje da mapa ne raste bez granice.
      if (buckets.size > 10_000) {
        for (const [k, v] of buckets)
          if (t - v.start >= windowMs) buckets.delete(k);
      }
      return {
        allowed: b.count <= limit,
        count: b.count,
        limit,
        retryAfter: Math.max(0, Math.ceil((b.start + windowMs - t) / 1000)),
      };
    },
    async reset(key) {
      if (key) buckets.delete(key);
      else buckets.clear();
    },
  };
}

/**
 * Fiksni prozor u Postgres-u: jedan atomski upsert po zahtevu, ispravan i kad
 * više instanci aplikacije istovremeno broji isti ključ.
 */
export function createDatabaseLimiter(database = db): Limiter {
  return {
    async hit(key, limit, windowSec) {
      const rows = await database.execute<{
        count: number;
        retry_after: number;
      }>(sql`
        insert into ${appRateLimit} (key, count, window_start)
        values (${key}, 1, now())
        on conflict (key) do update set
          count = case
            when ${appRateLimit.windowStart} <= now() - make_interval(secs => ${windowSec})
            then 1 else ${appRateLimit.count} + 1 end,
          window_start = case
            when ${appRateLimit.windowStart} <= now() - make_interval(secs => ${windowSec})
            then now() else ${appRateLimit.windowStart} end
        returning count,
          greatest(0, ceil(extract(epoch from (window_start + make_interval(secs => ${windowSec}) - now()))))::int as retry_after
      `);
      const row = rows[0]!;
      return {
        allowed: row.count <= limit,
        count: row.count,
        limit,
        retryAfter: row.retry_after,
      };
    },
    async reset(key) {
      if (key)
        await database
          .delete(appRateLimit)
          .where(sql`${appRateLimit.key} = ${key}`);
      else await database.delete(appRateLimit).where(sql`true`);
    },
  };
}

let limiter: Limiter | undefined;

export function getLimiter(): Limiter {
  limiter ??=
    env.RATE_LIMIT_DRIVER === "database"
      ? createDatabaseLimiter()
      : createMemoryLimiter();
  return limiter;
}

export function setLimiterForTests(l: Limiter | undefined) {
  limiter = l;
}

/** Briše istekle prozore (poziva ga maintenance posao). */
export async function cleanupRateLimits(olderThanSec = 24 * 3600) {
  const result = await db
    .delete(appRateLimit)
    .where(
      lt(
        appRateLimit.windowStart,
        sql`now() - make_interval(secs => ${olderThanSec})`,
      ),
    )
    .returning({ key: appRateLimit.key });
  return result.length;
}

/** IP klijenta iz zaglavlja koje postavlja tvoj proxy (TRUSTED_IP_HEADER). */
export function getClientIp(headers: Headers): string {
  const raw = headers.get(env.TRUSTED_IP_HEADER);
  const ip = raw?.split(",")[0]?.trim();
  if (!ip) return "unknown";
  return ip;
}
