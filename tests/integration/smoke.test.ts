import { describe, expect, it } from "vitest";

import { GET as health } from "~/app/api/health/route";
import { callerFor, createUser } from "../helpers/auth";

describe("infrastruktura testova", () => {
  it("health endpoint vidi test bazu", async () => {
    const res = await health();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("pravi korisnika i poziva zaštićenu proceduru sa pravom sesijom", async () => {
    const u = await createUser({ name: "Ana" });
    const api = await callerFor(u.cookie);
    expect(await api.post.listMine()).toEqual([]);
  });
});
