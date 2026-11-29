import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { env } from "~/env";
import { enqueue, enqueueEmail, registry } from "~/modules/jobs";
import { createInlineDriver } from "~/modules/jobs/drivers/inline";
import { createPgBossDriver } from "~/modules/jobs/drivers/pgboss";
import { defineJob, type AnyJobDefinition } from "~/modules/jobs/types";
import { db } from "~/server/db";
import { session, verification } from "~/server/db/auth-schema";
import { createUser, emailsTo, uniqueEmail } from "../helpers/auth";

const waitFor = async (cond: () => boolean | Promise<boolean>, ms = 15_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Uslov nije ispunjen na vreme");
};

describe("inline drajver", () => {
  it("izvršava posao i drain čeka završetak", async () => {
    const seen: number[] = [];
    const d = createInlineDriver({
      t: defineJob({
        schema: z.object({ n: z.number() }),
        handler: async ({ n }) => void seen.push(n),
      }),
    } as Record<string, AnyJobDefinition>);
    await d.enqueue("t", { n: 1 });
    await d.enqueue("t", { n: 2 });
    await d.drain();
    expect(seen.sort()).toEqual([1, 2]);
  });

  it("neispravan payload odbija odmah, kod pozivaoca", async () => {
    const d = createInlineDriver({
      t: defineJob({
        schema: z.object({ n: z.number() }),
        handler: async () => undefined,
      }),
    } as Record<string, AnyJobDefinition>);
    await expect(d.enqueue("t", { n: "x" })).rejects.toThrow();
    await expect(d.enqueue("nepostoji", {})).rejects.toThrow(/Nepoznat posao/);
  });

  it("ponavlja do retryLimit, pa odustaje bez rušenja procesa", async () => {
    let attempts = 0;
    const d = createInlineDriver({
      t: defineJob({
        schema: z.object({}),
        retryLimit: 2,
        handler: async () => {
          attempts++;
          throw new Error("pada");
        },
      }),
    } as Record<string, AnyJobDefinition>);
    await d.enqueue("t", {});
    await d.drain();
    expect(attempts).toBe(3);
  });
});

describe("pg-boss drajver (pravi red u Postgres-u)", () => {
  let driver: ReturnType<typeof createPgBossDriver> | undefined;
  afterEach(async () => {
    await driver?.stop();
    driver = undefined;
  });

  it("enqueue → worker obrađuje → posao završen", async () => {
    const seen: string[] = [];
    const queue = `test_ok_${Date.now()}`;
    driver = createPgBossDriver(env.DATABASE_URL, {
      [queue]: defineJob({
        schema: z.object({ v: z.string() }),
        handler: async ({ v }) => void seen.push(v),
      }),
    } as Record<string, AnyJobDefinition>);
    await driver.startWorkers();
    const id = await driver.enqueue(queue, { v: "zdravo" });
    expect(id).toBeTruthy();
    await waitFor(() => seen.length === 1);
    expect(seen).toEqual(["zdravo"]);
    await waitFor(
      async () =>
        (await driver!.boss.getJobById(queue, id!))?.state === "completed",
    );
  });

  it("neuspeh → retry → uspeh", async () => {
    let attempts = 0;
    const queue = `test_retry_${Date.now()}`;
    driver = createPgBossDriver(env.DATABASE_URL, {
      [queue]: defineJob({
        schema: z.object({}),
        retryLimit: 3,
        retryDelay: 1,
        handler: async () => {
          if (++attempts < 2) throw new Error("privremena greška");
        },
      }),
    } as Record<string, AnyJobDefinition>);
    await driver.startWorkers();
    await driver.enqueue(queue, {});
    await waitFor(() => attempts === 2, 20_000);
  }, 30_000);

  it("registruje cron raspored za poslove koji ga imaju", async () => {
    driver = createPgBossDriver(env.DATABASE_URL, registry);
    await driver.startWorkers();
    const schedules = await driver.boss.getSchedules();
    expect(schedules.map((s) => s.name)).toContain("maintenance.cleanup");
    expect(schedules.find((s) => s.name === "maintenance.cleanup")!.cron).toBe(
      registry["maintenance.cleanup"].cron,
    );
  });
});

describe("poslovi aplikacije", () => {
  it("email.send renderuje šablon i šalje", async () => {
    const to = uniqueEmail();
    await enqueueEmail(to, "welcome", {
      name: "Ana",
      url: "http://localhost:3000/dashboard",
    });
    const [mail] = await emailsTo(to);
    expect(mail).toMatchObject({ subject: "Dobro došao", tag: "welcome" });
    expect(mail!.text).toContain("Ana");
  });

  it("email.send odbija nepostojeći šablon i neispravnu adresu", async () => {
    await expect(
      enqueue("email.send", {
        to: "x@example.com",
        template: "nema" as never,
        data: {},
      }),
    ).rejects.toThrow();
    await expect(
      enqueue("email.send", {
        to: "nije-email",
        template: "welcome",
        data: {},
      }),
    ).rejects.toThrow();
  });

  it("maintenance.cleanup briše istekle sesije i verifikacije, a aktivne ostavlja", async () => {
    const live = await createUser();
    const expired = await createUser();
    await db
      .update(session)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(session.userId, expired.id));
    await db.insert(verification).values([
      {
        id: "v-old",
        identifier: "x",
        value: "y",
        expiresAt: new Date(Date.now() - 1000),
      },
      {
        id: "v-new",
        identifier: "x",
        value: "y",
        expiresAt: new Date(Date.now() + 3600_000),
      },
    ]);

    await registry["maintenance.cleanup"].handler(
      {},
      { attempt: 0, jobId: "t" },
    );

    expect(await db.$count(session, eq(session.userId, expired.id))).toBe(0);
    expect(await db.$count(session, eq(session.userId, live.id))).toBe(1);
    const ids = (
      await db.select({ id: verification.id }).from(verification)
    ).map((r) => r.id);
    expect(ids).toEqual(["v-new"]);
  });

  it("pg-boss šema postoji odvojeno od tabela aplikacije", async () => {
    const rows = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from information_schema.schemata where schema_name = 'pgboss'`,
    );
    expect(rows[0]!.n).toBe(1);
  });
});
