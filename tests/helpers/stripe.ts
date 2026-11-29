import type Stripe from "stripe";

import { env } from "~/env";
import { getStripe } from "~/modules/billing";

let seq = 0;

/** Minimalna Stripe pretplata u obliku API verzije koju koristimo (period na stavkama). */
export function fakeSubscription(o: {
  id?: string;
  customer: string;
  status: Stripe.Subscription.Status;
  userId?: string;
  periodEnd?: number;
  cancelAtPeriodEnd?: boolean;
  price?: string;
}): Stripe.Subscription {
  return {
    id: o.id ?? "sub_test_1",
    object: "subscription",
    customer: o.customer,
    status: o.status,
    cancel_at_period_end: o.cancelAtPeriodEnd ?? false,
    metadata: o.userId ? { userId: o.userId } : {},
    items: {
      object: "list",
      data: [
        {
          id: "si_1",
          current_period_end:
            o.periodEnd ?? Math.floor(Date.now() / 1000) + 30 * 86400,
          price: { id: o.price ?? env.STRIPE_PRICE_ID! },
        },
      ],
    },
  } as unknown as Stripe.Subscription;
}

export function fakeEvent(
  type: string,
  object: unknown,
  created?: number,
  id?: string,
): Stripe.Event {
  return {
    id: id ?? `evt_test_${++seq}_${Date.now()}`,
    object: "event",
    type,
    created: created ?? Math.floor(Date.now() / 1000),
    data: { object },
  } as unknown as Stripe.Event;
}

/** Potpisan zahtev, tačno onako kako ga šalje Stripe. */
export function signedWebhookRequest(
  event: Stripe.Event,
  secret = env.STRIPE_WEBHOOK_SECRET!,
) {
  const payload = JSON.stringify(event);
  const signature = getStripe().webhooks.generateTestHeaderString({
    payload,
    secret,
  });
  return new Request("http://localhost:3000/api/webhooks/stripe", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature": signature,
    },
    body: payload,
  });
}
