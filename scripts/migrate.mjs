// Primenjuje SQL migracije iz ./drizzle. Radi i u produkcijskoj Docker slici
// (koristi samo drizzle-orm i postgres, ne drizzle-kit).
// Idempotentno: već primenjene migracije se preskaču (prati ih tabela drizzle.__drizzle_migrations).
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL nije postavljen");
  process.exit(1);
}

const sql = postgres(url, { max: 1 });
try {
  await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
  console.log("Migracije primenjene");
} catch (err) {
  console.error("Migracija nije uspela:", err);
  process.exitCode = 1;
} finally {
  await sql.end();
}
