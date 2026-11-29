import { describe, expect, it } from "vitest";
import type Stripe from "stripe";

import {
  getStripe,
  periodEnd,
  STRIPE_API_VERSION,
  verifyEvent,
} from "~/modules/billing";

describe("billing: čista logika", () => {
  it("API verzija Stripe-a je zakucana na verziju SDK-a", () => {
    expect(STRIPE_API_VERSION).toBe("2026-10-28.endive");
  });

  it("periodEnd: najkasniji kraj među stavkama; bez stavki null", () => {
    const sub = (ends: number[]) =>
      ({
        items: { data: ends.map((e) => ({ current_period_end: e })) },
      }) as unknown as Stripe.Subscription;
    expect(periodEnd(sub([100, 300, 200]))!.getTime()).toBe(300_000);
    expect(periodEnd(sub([]))).toBeNull();
  });

  it("verifyEvent: ispravan potpis prolazi, istekli timestamp ne (zaštita od replay-a)", () => {
    const payload = JSON.stringify({
      id: "evt_1",
      object: "event",
      type: "x",
      data: { object: {} },
    });
    const stripe = getStripe();
    const ok = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_test_fake",
    });
    expect(verifyEvent(payload, ok).id).toBe("evt_1");

    const old = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_test_fake",
      timestamp: Math.floor(Date.now() / 1000) - 3600,
    });
    expect(() => verifyEvent(payload, old)).toThrow();
    expect(() => verifyEvent(payload, null)).toThrow(/Stripe-Signature/);
  });
});
