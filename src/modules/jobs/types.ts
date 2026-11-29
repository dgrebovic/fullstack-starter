import { type z } from "zod";

export type JobMeta = { attempt: number; jobId: string };

export type JobDefinition<S extends z.ZodTypeAny = z.ZodTypeAny> = {
  /** Validacija payload-a. Poslovi preživljavaju deploy, pa stari payload mora da se proveri. */
  schema: S;
  handler: (data: z.infer<S>, meta: JobMeta) => Promise<void>;
  /** Cron izraz (UTC). Samo za pgboss drajver; inline drajver ne zakazuje. */
  cron?: string;
  retryLimit?: number;
  /** Sekunde pre prvog ponovnog pokušaja; raste eksponencijalno. */
  retryDelay?: number;
  expireInSeconds?: number;
};

/** Definicija bilo kog posla, kako je vide drajveri (podaci su već validirani šemom). */
export type AnyJobDefinition = Omit<JobDefinition, "handler"> & {
  handler: (data: never, meta: JobMeta) => Promise<void>;
};

/** Poziva handler sa podacima koje je šema već proverila. */
export function runHandler(
  def: AnyJobDefinition,
  data: unknown,
  meta: JobMeta,
) {
  return (def.handler as (d: unknown, m: JobMeta) => Promise<void>)(data, meta);
}

/** Izvodi tip podataka handler-a iz Zod šeme. Svaka definicija posla prolazi kroz ovo. */
export function defineJob<S extends z.ZodTypeAny>(
  def: JobDefinition<S>,
): JobDefinition<S> {
  return def;
}

export interface JobDriver {
  readonly name: string;
  enqueue(
    name: string,
    data: unknown,
    opts?: { startAfterSeconds?: number; singletonKey?: string },
  ): Promise<string | null>;
  /** Čeka da se završe poslovi pokrenuti u ovom procesu (inline drajver; za testove i gašenje). */
  drain(): Promise<void>;
  stop(): Promise<void>;
}
