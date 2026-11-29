import { describe, expect, it } from "vitest";

import {
  cleanupRateLimits,
  createDatabaseLimiter,
  createMemoryLimiter,
} from "~/modules/rate-limit";

describe("rate limit u bazi", () => {
  it("dozvoljava tačno `limit` zahteva u prozoru", async () => {
    const l = createDatabaseLimiter();
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await l.hit("k", 3, 60));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results[3]!.retryAfter).toBeGreaterThan(0);
    expect(results[3]!.retryAfter).toBeLessThanOrEqual(60);
  });

  it("50 paralelnih zahteva: propušta TAČNO limit (atomski upsert, bez trke)", async () => {
    const l = createDatabaseLimiter();
    const results = await Promise.all(
      Array.from({ length: 50 }, () => l.hit("trka", 10, 60)),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    expect(new Set(results.map((r) => r.count)).size).toBe(50); // svaki zahtev dobio jedinstven broj
  });

  it("ključevi su nezavisni", async () => {
    const l = createDatabaseLimiter();
    await l.hit("a", 1, 60);
    expect((await l.hit("a", 1, 60)).allowed).toBe(false);
    expect((await l.hit("b", 1, 60)).allowed).toBe(true);
  });

  it("posle isteka prozora brojanje kreće ispočetka", async () => {
    const l = createDatabaseLimiter();
    await l.hit("p", 1, 1);
    expect((await l.hit("p", 1, 1)).allowed).toBe(false);
    await new Promise((r) => setTimeout(r, 1100));
    expect(await l.hit("p", 1, 1)).toMatchObject({ allowed: true, count: 1 });
  });

  it("čišćenje briše samo stare prozore", async () => {
    const l = createDatabaseLimiter();
    await l.hit("star", 5, 60);
    await new Promise((r) => setTimeout(r, 1100));
    await l.hit("nov", 5, 60);
    expect(await cleanupRateLimits(1)).toBe(1);
    expect((await l.hit("nov", 5, 60)).count).toBe(2);
  });
});

describe("rate limit u memoriji", () => {
  it("ista semantika kao baza, sa kontrolisanim satom", async () => {
    let t = 0;
    const l = createMemoryLimiter(() => t);
    expect((await l.hit("k", 2, 10)).allowed).toBe(true);
    expect((await l.hit("k", 2, 10)).allowed).toBe(true);
    const blocked = await l.hit("k", 2, 10);
    expect(blocked).toMatchObject({ allowed: false, retryAfter: 10 });
    t = 9_000;
    expect((await l.hit("k", 2, 10)).retryAfter).toBe(1);
    t = 10_000;
    expect(await l.hit("k", 2, 10)).toMatchObject({ allowed: true, count: 1 });
  });

  it("reset briše jedan ili sve ključeve", async () => {
    const l = createMemoryLimiter();
    await l.hit("a", 1, 60);
    await l.hit("b", 1, 60);
    await l.reset("a");
    expect((await l.hit("a", 1, 60)).allowed).toBe(true);
    expect((await l.hit("b", 1, 60)).allowed).toBe(false);
    await l.reset();
    expect((await l.hit("b", 1, 60)).allowed).toBe(true);
  });
});
