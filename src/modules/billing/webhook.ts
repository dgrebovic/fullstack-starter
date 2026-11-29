import { eq, sql } from "drizzle-orm";
import type Stripe from "stripe";

import { env } from "~/env";
import { db } from "~/server/db";
import { logger, serializeError } from "~/server/logger";
import { billingCustomer, stripeEvent, subscription } from "./schema";
import { getStripe } from "./stripe";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type WebhookOutcome = "processed" | "duplicate" | "ignored";

const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

export function verifyEvent(
  rawBody: string,
  signature: string | null,
): Stripe.Event {
  if (!signature) throw new Error("Nedostaje Stripe-Signature");
  return getStripe().webhooks.constructEvent(
    rawBody,
    signature,
    env.STRIPE_WEBHOOK_SECRET!,
  );
}

/** Kraj perioda je na stavkama pretplate (od API verzije 2025-03-31). Uzimamo najkasniji. */
export function periodEnd(sub: Stripe.Subscription): Date | null {
  const ends = sub.items.data
    .map((i) => i.current_period_end)
    .filter((n): n is number => !!n);
  return ends.length ? new Date(Math.max(...ends) * 1000) : null;
}

const customerId = (c: string | Stripe.Customer | Stripe.DeletedCustomer) =>
  typeof c === "string" ? c : c.id;

async function resolveUserId(
  tx: Tx,
  sub: Stripe.Subscription,
): Promise<string> {
  const fromMetadata = sub.metadata?.userId;
  if (fromMetadata) return fromMetadata;
  const row = await tx.query.billingCustomer.findFirst({
    where: eq(billingCustomer.stripeCustomerId, customerId(sub.customer)),
  });
  if (!row) {
    // Bacamo: transakcija se poništava, Stripe ponavlja isporuku kasnije.
    throw new Error(`Nepoznat vlasnik pretplate ${sub.id}`);
  }
  return row.userId;
}

async function upsertSubscription(
  tx: Tx,
  sub: Stripe.Subscription,
  eventCreated: Date,
) {
  const userId = await resolveUserId(tx, sub);
  const values = {
    id: sub.id,
    userId,
    stripeCustomerId: customerId(sub.customer),
    status: sub.status,
    priceId: sub.items.data[0]?.price.id ?? null,
    currentPeriodEnd: periodEnd(sub),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    stripeUpdatedAt: eventCreated,
  };
  await tx
    .insert(subscription)
    .values(values)
    .onConflictDoUpdate({
      target: subscription.id,
      set: {
        status: values.status,
        priceId: values.priceId,
        currentPeriodEnd: values.currentPeriodEnd,
        cancelAtPeriodEnd: values.cancelAtPeriodEnd,
        stripeUpdatedAt: values.stripeUpdatedAt,
      },
      // Stripe ne garantuje redosled: stariji događaj ne sme da pregazi noviji.
      setWhere: sql`${subscription.stripeUpdatedAt} <= excluded.stripe_updated_at`,
    });
}

/**
 * Obrada je idempotentna i atomična: upis ID-ja događaja i promena stanja su u istoj
 * transakciji. Duplikat se preskače; greška poništava sve, pa Stripe-ov retry radi ispravno.
 */
export async function processEvent(
  event: Stripe.Event,
): Promise<WebhookOutcome> {
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(stripeEvent)
      .values({ id: event.id, type: event.type })
      .onConflictDoNothing()
      .returning({ id: stripeEvent.id });
    if (inserted.length === 0) return "duplicate";

    const created = new Date(event.created * 1000);

    if (SUBSCRIPTION_EVENTS.has(event.type)) {
      await upsertSubscription(
        tx,
        event.data.object as Stripe.Subscription,
        created,
      );
      return "processed";
    }

    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      // Veza korisnik ↔ customer, ako je checkout napravljen van naše aplikacije.
      if (s.client_reference_id && s.customer) {
        await tx
          .insert(billingCustomer)
          .values({
            userId: s.client_reference_id,
            stripeCustomerId: customerId(s.customer),
          })
          .onConflictDoNothing();
      }
      return "processed";
    }

    return "ignored";
  });
}

export async function POST(req: Request) {
  // [module:billing] /api/webhooks/stripe
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
    return new Response("Billing nije podešen", { status: 404 });
  }

  let event: Stripe.Event;
  try {
    event = verifyEvent(await req.text(), req.headers.get("stripe-signature"));
  } catch (err) {
    logger.warn("billing.webhook_invalid_signature", {
      error: serializeError(err),
    });
    return new Response("Neispravan potpis", { status: 400 });
  }

  try {
    const outcome = await processEvent(event);
    logger.info("billing.webhook", { id: event.id, type: event.type, outcome });
    return Response.json({ received: true, outcome });
  } catch (err) {
    logger.error("billing.webhook_failed", {
      id: event.id,
      type: event.type,
      error: serializeError(err),
    });
    // 500 → Stripe ponavlja isporuku sa eksponencijalnim čekanjem (do 3 dana).
    return new Response("Obrada nije uspela", { status: 500 });
  }
}
