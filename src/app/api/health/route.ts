import { sql } from "drizzle-orm";

import { db } from "~/server/db";

export const dynamic = "force-dynamic";

/** Za load balancer / uptime monitoring: 200 ako app i baza rade, 503 ako ne. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ status: "ok" });
  } catch {
    return Response.json(
      { status: "error", db: "unreachable" },
      { status: 503 },
    );
  }
}
