import { relations } from "drizzle-orm";
import {
  bigint,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import { user } from "../../server/db/auth-schema";

/**
 * [module:storage] Metapodaci fajlova. Sam sadržaj je u storage-u (lokalni disk ili S3).
 * pending  → upload URL izdat, fajl još nije potvrđen
 * uploaded → potvrđeno da objekat postoji i odgovara deklarisanoj veličini
 */
export const fileStatus = pgEnum("file_status", ["pending", "uploaded"]);

export const files = pgTable(
  "file",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Ključ objekta u storage-u. Nikad ne sadrži ime koje je korisnik poslao. */
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    status: fileStatus("status").default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
  },
  (t) => [
    index("file_owner_created_idx").on(t.ownerId, t.createdAt),
    index("file_status_created_idx").on(t.status, t.createdAt),
  ],
);

export const fileRelations = relations(files, ({ one }) => ({
  owner: one(user, { fields: [files.ownerId], references: [user.id] }),
}));
