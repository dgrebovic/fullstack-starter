import { sql } from "drizzle-orm";

import { db } from "~/server/db";

/** Prazni sve tabele aplikacije (ne i pg-boss šemu ni istoriju migracija). */
export async function resetDatabase() {
  const rows = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  await db.execute(sql.raw(`truncate ${list} restart identity cascade`));
}
