/**
 * [module:jobs] Worker proces za JOBS_DRIVER=pgboss.
 *   razvoj:     npm run worker
 *   produkcija: node dist/worker.mjs   (npm run build:worker; vidi Dockerfile i docker-compose.yml)
 *
 * Skalira se nezavisno od web procesa; više workera bezbedno deli isti red.
 */
import { env } from "~/env";
import { createPgBossDriver } from "~/modules/jobs/drivers/pgboss";
import { registry } from "~/modules/jobs/registry";
import { assertValidConfig } from "~/server/config-check";
import { logger, serializeError } from "~/server/logger";

async function main() {
  assertValidConfig();
  if (env.JOBS_DRIVER !== "pgboss") {
    logger.warn("worker.not_needed", {
      reason: "JOBS_DRIVER nije pgboss; poslovi se izvršavaju u web procesu",
    });
    return;
  }

  const driver = createPgBossDriver(env.DATABASE_URL, registry);
  await driver.startWorkers();
  logger.info("worker.started", { jobs: Object.keys(registry) });

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info("worker.stopping", { signal });
    // Graciozno: poslovi u toku se završavaju (do 20 s), novi se ne preuzimaju.
    await driver.stop();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  logger.error("worker.crashed", { error: serializeError(err) });
  process.exit(1);
});
