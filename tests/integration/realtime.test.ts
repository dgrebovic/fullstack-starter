import { afterEach, describe, expect, it } from "vitest";

import { publish, subscribe, subscriberCount } from "~/modules/realtime";
import { GET as sse } from "~/modules/realtime/route";
import { callerFor, createUser } from "../helpers/auth";

const waitFor = async (cond: () => boolean, ms = 5000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("Događaj nije stigao");
    await new Promise((r) => setTimeout(r, 25));
  }
};

/** Čita SSE stream i skuplja događaje dok se ne prekine. */
function readEvents(res: Response) {
  const events: { event: string; data: unknown }[] = [];
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const done = (async () => {
    for (;;) {
      const { value, done } = await reader
        .read()
        .catch(() => ({ value: undefined, done: true }));
      if (done) return;
      buf += decoder.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const ev = /^event: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.+)$/m.exec(block)?.[1];
        if (ev && data) events.push({ event: ev, data: JSON.parse(data) });
      }
    }
  })();
  return { events, done };
}

describe("realtime bus (Postgres LISTEN/NOTIFY)", () => {
  const unsubs: (() => void)[] = [];
  afterEach(() => unsubs.splice(0).forEach((u) => u()));

  it("pretplatnik dobija događaj sa svoje teme", async () => {
    const got: unknown[] = [];
    unsubs.push(await subscribe(["user:a"], (e) => got.push(e)));
    expect(await publish("user:a", "post.created", { id: 7 })).toBe(true);
    await waitFor(() => got.length === 1);
    expect(got[0]).toEqual({
      topic: "user:a",
      event: "post.created",
      data: { id: 7 },
    });
  });

  it("teme su izolovane: korisnik ne dobija tuđe događaje", async () => {
    const a: unknown[] = [];
    const b: unknown[] = [];
    unsubs.push(await subscribe(["user:a"], (e) => a.push(e)));
    unsubs.push(await subscribe(["user:b"], (e) => b.push(e)));
    await publish("user:b", "post.created", { id: 1 });
    await waitFor(() => b.length === 1);
    await new Promise((r) => setTimeout(r, 150));
    expect(a).toEqual([]);
  });

  it("posle odjave pretplate nema više događaja i nema curenja slušalaca", async () => {
    const before = subscriberCount();
    const got: unknown[] = [];
    const unsub = await subscribe(["user:c", "org:x"], (e) => got.push(e));
    expect(subscriberCount()).toBe(before + 2);
    unsub();
    expect(subscriberCount()).toBe(before);
    await publish("user:c", "post.created", { id: 1 });
    await new Promise((r) => setTimeout(r, 200));
    expect(got).toEqual([]);
  });

  it("prevelik payload se odbija bez bacanja (realtime ne sme da obori mutaciju)", async () => {
    const huge = { id: "x".repeat(9000) };
    await expect(publish("user:a", "file.uploaded", huge)).resolves.toBe(false);
  });
});

describe("SSE ruta /api/realtime", () => {
  it("bez sesije vraća 401", async () => {
    const res = await sse(new Request("http://localhost:3000/api/realtime"));
    expect(res.status).toBe(401);
  });

  it("prijavljen korisnik dobija ready i svoje događaje posle mutacije, ali ne tuđe", async () => {
    const ana = await createUser();
    const ivan = await createUser();
    const ctrl = new AbortController();
    const res = await sse(
      new Request("http://localhost:3000/api/realtime", {
        headers: { Cookie: ana.cookie },
        signal: ctrl.signal,
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
    expect(res.headers.get("x-accel-buffering")).toBe("no");

    const stream = readEvents(res);
    await waitFor(() => stream.events.some((e) => e.event === "ready"));

    await (await callerFor(ivan.cookie)).post.create({ name: "Ivanova" });
    const post = await (
      await callerFor(ana.cookie)
    ).post.create({ name: "Anina" });
    await waitFor(() => stream.events.some((e) => e.event === "post.created"));

    const created = stream.events.filter((e) => e.event === "post.created");
    expect(created).toEqual([{ event: "post.created", data: { id: post.id } }]);

    ctrl.abort();
    await stream.done;
  });
});
