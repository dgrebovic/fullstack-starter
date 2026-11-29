import type { z } from "zod";

import { env } from "~/env";
import type { TemplateData, TemplateName } from "~/modules/email";

import { createInlineDriver } from "./drivers/inline";
import { createPgBossDriver } from "./drivers/pgboss";
import { registry, type JobName } from "./registry";
import type { JobDriver } from "./types";

/**
 * [module:jobs] Javni API: enqueue (tipiziran po imenu posla) i enqueueEmail.
 * Novi posao: dodaj definiciju u registry.ts. Ništa drugo ne treba menjati.
 */
let driver: JobDriver | undefined;

export function getJobDriver(): JobDriver {
  driver ??=
    env.JOBS_DRIVER === "pgboss"
      ? createPgBossDriver(env.DATABASE_URL, registry)
      : createInlineDriver(registry);
  return driver;
}

export function setJobDriverForTests(d: JobDriver | undefined) {
  driver = d;
}

export type JobPayload<N extends JobName> = z.input<
  (typeof registry)[N]["schema"]
>;

export function enqueue<N extends JobName>(
  name: N,
  data: JobPayload<N>,
  opts?: { startAfterSeconds?: number; singletonKey?: string },
) {
  return getJobDriver().enqueue(name, data, opts);
}

/** Email kroz red poslova: retry, i HTTP odgovor ne čeka slanje. */
export function enqueueEmail<T extends TemplateName>(
  to: string,
  template: T,
  data: TemplateData<T>,
) {
  return enqueue("email.send", {
    to,
    template,
    data,
  });
}

export { registry, type JobName } from "./registry";
