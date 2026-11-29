import Stripe from "stripe";

import { env } from "~/env";

/**
 * Verzija Stripe API-ja je zakucana: Stripe menja oblik objekata između verzija
 * (npr. current_period_end je prešao sa pretplate na stavke). Menjaj je svesno,
 * zajedno sa testovima u tests/unit/billing-*.test.ts.
 */
export const STRIPE_API_VERSION = "2026-10-28.endive" as const;

let client: Stripe | undefined;

export function getStripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY)
    throw new Error("Billing nije podešen (STRIPE_SECRET_KEY)");
  client ??= new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: STRIPE_API_VERSION,
    maxNetworkRetries: 2,
    timeout: 15_000,
    appInfo: { name: "fullstack-starter" },
  });
  return client;
}

export function setStripeForTests(s: Stripe | undefined) {
  client = s;
}
