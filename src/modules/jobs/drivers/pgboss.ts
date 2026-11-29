import { PgBoss } from "pg-boss";

import { logger, serializeError } from "~/server/logger";
import { runHandler, type AnyJobDefinition, type JobDriver } from "../types";

/**
 * Trajni red poslova u Postgres-u (šema "pgboss"). Web proces samo dodaje poslove,
 * worker proces (src/worker.ts) ih izvršava i zakazuje cron.
 */
export function createPgBossDriver(
  connectionString: string,
  registry: Record<string, AnyJobDefinition>,
): JobDriver & {
  boss: PgBoss;
  start(): Promise<void>;
  startWorkers(): Promise<void>;
} {
  // Producer ne nadgleda održavanje i ne zakazuje; to radi worker.
  const boss = new PgBoss({
    connectionString,
    supervise: false,
    schedule: false,
    max: 3,
  });
  boss.on("error", (err) =>
    logger.error("pgboss.error", { error: serializeError(err) }),
  );

  let started: Promise<void> | undefined;
  const queues = new Set<string>();

  async function ensureQueue(name: string) {
    if (queues.has(name)) return;
    const def = registry[name];
    if (!def) throw new Error(`Nepoznat posao: ${name}`);
    const existing = await boss.getQueue(name);
    if (!existing) {
      try {
        await boss.createQueue(name, {
          retryLimit: def.retryLimit ?? 3,
          retryDelay: def.retryDelay ?? 30,
          retryBackoff: true,
          expireInSeconds: def.expireInSeconds ?? 15 * 60,
        });
      } catch (err) {
        // Drugi proces ga je napravio u međuvremenu.
        if (!(await boss.getQueue(name))) throw err;
      }
    }
    queues.add(name);
  }

  const driver = {
    name: "pgboss",
    boss,
    async start() {
      started ??= boss.start().then(() => undefined);
      await started;
    },
    async enqueue(
      name: string,
      data: unknown,
      opts?: { startAfterSeconds?: number; singletonKey?: string },
    ) {
      const def = registry[name];
      if (!def) throw new Error(`Nepoznat posao: ${name}`);
      const parsed = def.schema.parse(data) as object;
      await driver.start();
      await ensureQueue(name);
      return boss.send(name, parsed, {
        startAfter: opts?.startAfterSeconds,
        singletonKey: opts?.singletonKey,
      });
    },
    /** Samo worker: registruje obrađivače i cron. */
    async startWorkers() {
      await driver.start();
      for (const [name, def] of Object.entries(registry)) {
        await ensureQueue(name);
        await boss.work<unknown>(
          name,
          { localConcurrency: 2 },
          async (jobs) => {
            for (const job of jobs) {
              const started = Date.now();
              try {
                await runHandler(def, def.schema.parse(job.data), {
                  attempt: job.retryCount,
                  jobId: job.id,
                });
                logger.info("job.completed", {
                  name,
                  jobId: job.id,
                  durationMs: Date.now() - started,
                });
              } catch (err) {
                logger.error("job.failed", {
                  name,
                  jobId: job.id,
                  attempt: job.retryCount,
                  error: serializeError(err),
                });
                throw err; // pg-boss zakazuje retry
              }
            }
          },
        );
        if (def.cron) {
          await boss.schedule(name, def.cron, {}, { tz: "UTC" });
        } else {
          // Ako je cron uklonjen iz definicije, ukloni i stari raspored iz baze.
          await boss.unschedule(name).catch(() => undefined);
        }
      }
    },
    async drain() {
      /* pgboss: poslovi su trajni, nema šta da se čeka u procesu */
    },
    async stop() {
      if (started) await boss.stop({ graceful: true, timeout: 20_000 });
    },
  };
  return driver;
}
