import { describe, expect, it } from "vitest";

import { callerFor, createUser, randomIp } from "../helpers/auth";

describe("beleške (primer domenskog routera)", () => {
  it("kreira, lista (najnovije prvo) i briše svoje beleške", async () => {
    const u = await createUser();
    const api = await callerFor(u.cookie);

    const a = await api.post.create({ name: "  prva  " });
    const b = await api.post.create({ name: "druga" });
    expect(a.name).toBe("prva"); // trim
    expect(a.createdById).toBe(u.id);

    expect((await api.post.listMine()).map((p) => p.id)).toEqual([b.id, a.id]);
    await api.post.delete({ id: a.id });
    expect((await api.post.listMine()).map((p) => p.id)).toEqual([b.id]);
  });

  it("korisnik ne vidi i ne može da obriše tuđe beleške", async () => {
    const ana = await createUser({ name: "Ana" });
    const ivan = await createUser({ name: "Ivan" });
    const anaApi = await callerFor(ana.cookie);
    const ivanApi = await callerFor(ivan.cookie);

    const post = await anaApi.post.create({ name: "Anina" });
    expect(await ivanApi.post.listMine()).toEqual([]);
    // Ista greška kao za nepostojeći ID: ne otkriva da tuđa beleška postoji.
    await expect(ivanApi.post.delete({ id: post.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(ivanApi.post.delete({ id: 999_999 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await anaApi.post.listMine()).toHaveLength(1);
  });

  it("validira ulaz pre pristupa bazi", async () => {
    const api = await callerFor((await createUser()).cookie);
    await expect(api.post.create({ name: "   " })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(
      api.post.create({ name: "x".repeat(257) }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(api.post.delete({ id: -1 })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(api.post.listMine({ limit: 1000 })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(await api.post.listMine()).toEqual([]);
  });

  it("bez sesije: javna procedura radi, zaštićene odbijaju", async () => {
    const api = await callerFor();
    expect(await api.post.hello({ text: "svete" })).toEqual({
      greeting: "Zdravo, svete",
    });
    await expect(api.post.listMine()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(api.post.create({ name: "x" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  // [module:rate-limit] start
  it("poštuje limit od 30 kreiranja u minuti po korisniku, nezavisno od IP adrese", async () => {
    const u = await createUser();
    for (let i = 0; i < 30; i++) {
      // Svaki zahtev sa druge IP adrese: limit je po korisniku, ne po IP-ju.
      await (
        await callerFor(u.cookie, randomIp())
      ).post.create({ name: `b${i}` });
    }
    await expect(
      (await callerFor(u.cookie)).post.create({ name: "previše" }),
    ).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    // Drugi korisnik nije pogođen.
    const other = await createUser();
    await expect(
      (await callerFor(other.cookie)).post.create({ name: "ok" }),
    ).resolves.toBeTruthy();
  });
  // [module:rate-limit] end
});
