import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/**
 * Jednom pre svih integracionih testova: napravi test bazu ako ne postoji i primeni
 * PRAVE migracije iz ./drizzle (iste kao produkcija, ne `db:push`).
 */
export default async function setup() {
  const url = new URL(
    process.env.TEST_DATABASE_URL ??
      "postgresql://postgres:postgres@localhost:5432/app_test",
  );
  const dbName = url.pathname.slice(1);
  if (!/^[a-z0-9_]+$/i.test(dbName))
    throw new Error(`Neispravno ime test baze: ${dbName}`);
  if (!/test/i.test(dbName)) {
    throw new Error(
      `Test baza mora u imenu imati "test" (dobijeno: ${dbName}); testovi brišu podatke.`,
    );
  }

  const admin = new URL(url);
  admin.pathname = "/postgres";
  const sql = postgres(admin.toString(), { max: 1, onnotice: () => undefined });
  const exists = await sql`select 1 from pg_database where datname = ${dbName}`;
  if (exists.length === 0) await sql.unsafe(`create database "${dbName}"`);
  await sql.end();

  const conn = postgres(url.toString(), { max: 1, onnotice: () => undefined });
  await migrate(drizzle(conn), { migrationsFolder: "./drizzle" });
  await conn.end();
}
