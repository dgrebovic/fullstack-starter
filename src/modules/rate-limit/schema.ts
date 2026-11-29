import {
  bigint,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * [module:rate-limit]
 * Dve tabele, dva vlasnika:
 *  - rate_limit: vlasnik je Better Auth (limiti na auth endpointima); ne piši u nju.
 *  - app_rate_limit: vlasnik je ovaj modul (limiti na tRPC procedurama).
 */
export const authRateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const appRateLimit = pgTable(
  "app_rate_limit",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  },
  (t) => [index("app_rate_limit_window_start_idx").on(t.windowStart)],
);
