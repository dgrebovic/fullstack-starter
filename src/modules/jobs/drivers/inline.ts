import { randomUUID } from "node:crypto";

import { logger, serializeError } from "~/server/logger";
import { runHandler, type AnyJobDefinition, type JobDriver } from "../types";

/**
 * Izvršava posao u istom procesu, odmah, bez čekanja na njega u pozivaocu.
 * Nema trajnosti ni retry-a između restartova: za razvoj, testove i serverless bez workera.
 * Ponovni pokušaji u okviru istog procesa poštuju retryLimit (bez kašnjenja).
 */
export function createInlineDriver(
  registry: Record<string, AnyJobDefinition>,
): JobDriver {
  const pending = new Set<Promise<void>>();

  async function run(name: string, data: unknown, jobId: string) {
    const def = registry[name];
    if (!def) throw new Error(`Nepoznat posao: ${name}`);
    const parsed = def.schema.parse(data) as unknown;
    const attempts = (def.retryLimit ?? 0) + 1;

    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        await runHandler(def, parsed, { attempt, jobId });
        return;
      } catch (err) {
        if (attempt === attempts - 1) {
          logger.error("job.failed", {
            name,
            jobId,
            attempt,
            error: serializeError(err),
          });
        } else {
          logger.warn("job.retry", {
            name,
            jobId,
            attempt,
            error: serializeError(err),
          });
        }
      }
    }
  }

  return {
    name: "inline",
    async enqueue(name, data, opts) {
      const def = registry[name];
      if (!def) throw new Error(`Nepoznat posao: ${name}`);
      // Greška u payload-u je greška pozivaoca: baca odmah, kao i pgboss drajver.
      def.schema.parse(data);

      const jobId = randomUUID();
      const delayMs = (opts?.startAfterSeconds ?? 0) * 1000;
      const p = (
        delayMs ? new Promise((r) => setTimeout(r, delayMs)) : Promise.resolve()
      )
        .then(() => run(name, data, jobId))
        .finally(() => pending.delete(p));
      pending.add(p);
      return jobId;
    },
    async drain() {
      while (pending.size > 0) await Promise.allSettled([...pending]);
    },
    async stop() {
      await this.drain();
    },
  };
}
