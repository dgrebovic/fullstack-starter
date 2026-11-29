import { and, desc, eq, inArray } from "drizzle-orm";

import { env } from "~/env";
import { appUrl } from "~/server/features";
import { db } from "~/server/db";
import { billingCustomer, subscription } from "./schema";
import { getStripe } from "./stripe";

/**
 * Statusi koji daju pristup plaćenim funkcijama. past_due je uključen namerno:
 * Stripe automatski ponavlja naplatu nekoliko dana, i korisnik ne treba da izgubi
 * pristup zbog privremeno odbijene kartice. Pristup prestaje sa unpaid/canceled.
 */
export const ENTITLED_STATUSES = ["active", "trialing", "past_due"] as const;

export type Plan = "free" | "pro";

export class BillingError extends Error {
  constructor(
    public code: "ALREADY_SUBSCRIBED" | "NO_CUSTOMER",
    message: string,
  ) {
    super(message);
    this.name = "BillingError";
  }
}

export async function getEntitlements(userId: string) {
  const sub = await db.query.subscription.findFirst({
    where: and(
      eq(subscription.userId, userId),
      inArray(subscription.status, [...ENTITLED_STATUSES]),
    ),
    orderBy: [desc(subscription.currentPeriodEnd)],
  });
  return {
    plan: sub ? ("pro" satisfies Plan) : ("free" satisfies Plan),
    subscription: sub ?? null,
    paymentIssue: sub?.status === "past_due",
  };
}

/**
 * Jedan Stripe customer po korisniku. idempotencyKey sprečava da dva istovremena
 * zahteva naprave dva customer-a u Stripe-u; unique ključ to isto garantuje u bazi.
 */
export async function getOrCreateCustomer(user: {
  id: string;
  email: string;
  name: string;
}) {
  const existing = await db.query.billingCustomer.findFirst({
    where: eq(billingCustomer.userId, user.id),
  });
  if (existing) return existing.stripeCustomerId;

  const customer = await getStripe().customers.create(
    { email: user.email, name: user.name, metadata: { userId: user.id } },
    { idempotencyKey: `customer-create:${user.id}` },
  );
  await db
    .insert(billingCustomer)
    .values({ userId: user.id, stripeCustomerId: customer.id })
    .onConflictDoNothing();

  const row = await db.query.billingCustomer.findFirst({
    where: eq(billingCustomer.userId, user.id),
  });
  return row!.stripeCustomerId;
}

export async function createCheckoutSession(user: {
  id: string;
  email: string;
  name: string;
}) {
  const { plan } = await getEntitlements(user.id);
  if (plan === "pro") {
    throw new BillingError(
      "ALREADY_SUBSCRIBED",
      "Već imaš aktivnu pretplatu. Upravljaj njome u portalu.",
    );
  }
  const customer = await getOrCreateCustomer(user);
  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: user.id,
    line_items: [{ price: env.STRIPE_PRICE_ID!, quantity: 1 }],
    // userId na pretplati: webhook zna kome pripada i bez dodatnog upita.
    subscription_data: { metadata: { userId: user.id } },
    allow_promotion_codes: true,
    success_url: `${appUrl}/billing?status=success`,
    cancel_url: `${appUrl}/billing?status=cancelled`,
  });
  return session.url!;
}

export async function createPortalSession(userId: string) {
  const row = await db.query.billingCustomer.findFirst({
    where: eq(billingCustomer.userId, userId),
  });
  if (!row)
    throw new BillingError("NO_CUSTOMER", "Nemaš pretplatu za upravljanje.");
  const portal = await getStripe().billingPortal.sessions.create({
    customer: row.stripeCustomerId,
    return_url: `${appUrl}/billing`,
  });
  return portal.url;
}
