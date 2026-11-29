import { describe, expect, it } from "vitest";

import { buildCsp } from "~/server/security/csp";

const parse = (csp: string) =>
  Object.fromEntries(
    csp.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]),
  );
const empty = { connect: [], img: [], script: [], frame: [] };

describe("CSP", () => {
  it("produkcija: nonce + strict-dynamic, bez unsafe-eval i bez unsafe-inline skripti", () => {
    const p = parse(buildCsp({ nonce: "abc", isDev: false, sources: empty }));
    expect(p["script-src"]).toEqual([
      "'self'",
      "'nonce-abc'",
      "'strict-dynamic'",
    ]);
    expect(p["script-src"]).not.toContain("'unsafe-inline'");
    expect(p["frame-ancestors"]).toEqual(["'none'"]);
    expect(p["object-src"]).toEqual(["'none'"]);
    expect(p["base-uri"]).toEqual(["'self'"]);
    expect(p["form-action"]).toEqual(["'self'"]);
    expect(p["frame-src"]).toEqual(["'none'"]);
    expect(Object.keys(p)).toContain("upgrade-insecure-requests");
  });

  it("razvoj: dozvoljava eval (Fast Refresh) i websocket, bez upgrade-insecure-requests", () => {
    const p = parse(buildCsp({ nonce: "n", isDev: true, sources: empty }));
    expect(p["script-src"]).toContain("'unsafe-eval'");
    expect(p["connect-src"]).toContain("ws:");
    expect(Object.keys(p)).not.toContain("upgrade-insecure-requests");
  });

  it("dodaje izvore aktivnih modula bez duplikata", () => {
    const p = parse(
      buildCsp({
        nonce: "n",
        isDev: false,
        sources: {
          connect: [
            "https://b.s3.eu.amazonaws.com",
            "https://o1.ingest.sentry.io",
            "https://b.s3.eu.amazonaws.com",
          ],
          img: ["https://b.s3.eu.amazonaws.com"],
          script: [],
          frame: ["https://js.stripe.com"],
        },
      }),
    );
    expect(p["connect-src"]).toEqual([
      "'self'",
      "https://b.s3.eu.amazonaws.com",
      "https://o1.ingest.sentry.io",
    ]);
    expect(p["img-src"]).toContain("https://b.s3.eu.amazonaws.com");
    expect(p["frame-src"]).toEqual(["https://js.stripe.com"]);
  });
});
