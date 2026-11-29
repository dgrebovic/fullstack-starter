import { relations } from "drizzle-orm";
import { index, pgTable } from "drizzle-orm/pg-core";

import { account, session, user } from "./auth-schema";

/**
 * Jedinstvena šema baze: auth tabele (auth-schema.ts), domenske tabele ovde,
 * i tabele modula (src/modules/<modul>/schema.ts) re-eksportovane na dnu.
 *
 * Uklanjanje modula: obriši njegov red ispod, pa `npm run db:generate`.
 */

/** Primer domenske tabele. Zameni/obriši kad kreneš sa pravom aplikacijom. */
export const posts = pgTable(
  "post",
  (d) => ({
    id: d.integer().primaryKey().generatedByDefaultAsIdentity(),
    name: d.varchar({ length: 256 }).notNull(),
    createdById: d
      .text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: d.timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: d.timestamp({ withTimezone: true }).$onUpdate(() => new Date()),
  }),
  (t) => [
    index("post_created_by_created_at_idx").on(t.createdById, t.createdAt),
  ],
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  posts: many(posts),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));

export const postRelations = relations(posts, ({ one }) => ({
  createdBy: one(user, { fields: [posts.createdById], references: [user.id] }),
}));

export * from "./auth-schema";

// ── Šeme modula ─────────────────────────────────────────────────────────────
export * from "../../modules/organizations/schema"; // [module:organizations]
export * from "../../modules/rate-limit/schema"; // [module:rate-limit]
export * from "../../modules/storage/schema"; // [module:storage]
export * from "../../modules/billing/schema"; // [module:billing]
