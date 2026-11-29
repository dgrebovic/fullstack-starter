import { describe, expect, it } from "vitest";

import { sentryOrigin } from "~/modules/monitoring/origin";
import {
  SENTRY_DATA_COLLECTION,
  sentryDataCollection,
} from "~/modules/monitoring/privacy";

describe("monitoring: CSP origin", () => {
  it("izvlači origin iz Sentry DSN-a, bez ključa", () => {
    expect(sentryOrigin("https://abc123@o42.ingest.sentry.io/77")).toBe(
      "https://o42.ingest.sentry.io",
    );
    expect(sentryOrigin(undefined)).toBeNull();
    expect(sentryOrigin("nije url")).toBeNull();
  });
});

describe("Sentry politika privatnosti", () => {
  it("ne šalje kolačiće, tela zahteva, query parametre ni podatke o korisniku", () => {
    expect(SENTRY_DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
    });
    expect(SENTRY_DATA_COLLECTION.httpHeaders.response).toBe(false);
  });

  it("dozvoljena zaglavlja ne uključuju ništa sa tokenima", () => {
    const allowed = sentryDataCollection().httpHeaders.request.allow.map((h) =>
      h.toLowerCase(),
    );
    for (const h of [
      "cookie",
      "authorization",
      "x-api-key",
      "stripe-signature",
    ])
      expect(allowed).not.toContain(h);
  });
});
