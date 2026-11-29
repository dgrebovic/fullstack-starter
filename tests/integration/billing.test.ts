import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getEntitlements, getStripe, processEvent } from "~/modules/billing";
import {
  billingCustomer,
  stripeEvent,
  subscription,
} from "~/modules/billing/schema";
import { POST as webhook } from "~/modules/billing/webhook";
import { db } from "~/server/db";
import { callerFor, createUser } from "../helpers/auth";
import {
  fakeEvent,
  fakeSubscription,
  signedWebhookRequest,
} from "../helpers/stripe";

const now = () => Math.floor(Date.now() / 1000);

async function userWithCustomer(customer = "cus_test_1") {
  const u = await createUser();
  await db
    .insert(billingCustomer)
    .values({ userId: u.id, stripeCustomerId: customer });
  return u;
}

describe("webhook: obrada događaja", () => {
  it("created → pro; deleted → free", async () => {
    const u = await userWithCustomer();
    await processEvent(
      fakeEvent(
        "customer.subscription.created",
        fakeSubscription({ customer: "cus_test_1", status: "active" }),
      ),
    );
    expect((await getEntitlements(u.id)).plan).toBe("pro");

    await processEvent(
      fakeEvent(
        "customer.subscription.deleted",
        fakeSubscription({ customer: "cus_test_1", status: "canceled" }),
        now() + 1,
      ),
    );
    expect((await getEntitlements(u.id)).plan).toBe("free");
  });

  it("isti događaj dva puta se obrađuje jednom", async () => {
    const u = await userWithCustomer();
    const ev = fakeEvent(
      "customer.subscription.created",
      fakeSubscription({ customer: "cus_test_1", status: "active" }),
    );
    expect(await processEvent(ev)).toBe("processed");
    // Između isporuka korisnik otkazuje; ponovljena stara isporuka ne sme da vrati "active".
    await db
      .update(subscription)
      .set({ status: "canceled" })
      .where(eq(subscription.id, "sub_test_1"));
    expect(await processEvent(ev)).toBe("duplicate");
    expect((await getEntitlements(u.id)).plan).toBe("free");
    expect(await db.$count(stripeEvent)).toBe(1);
  });

  it("stariji događaj koji stigne kasnije ne pregazi noviji", async () => {
    const u = await userWithCustomer();
    const t = now();
    await processEvent(
      fakeEvent(
        "customer.subscription.updated",
        fakeSubscription({ customer: "cus_test_1", status: "canceled" }),
        t + 10,
      ),
    );
    await processEvent(
      fakeEvent(
        "customer.subscription.created",
        fakeSubscription({ customer: "cus_test_1", status: "active" }),
        t,
      ),
    );
    const row = await db.query.subscription.findFirst();
    expect(row!.status).toBe("canceled");
    expect((await getEntitlements(u.id)).plan).toBe("free");
  });

  it("past_due zadržava pristup uz upozorenje; unpaid ga ukida", async () => {
    const u = await userWithCustomer();
    const t = now();
    await processEvent(
      fakeEvent(
        "customer.subscription.updated",
        fakeSubscription({ customer: "cus_test_1", status: "past_due" }),
        t,
      ),
    );
    expect(await getEntitlements(u.id)).toMatchObject({
      plan: "pro",
      paymentIssue: true,
    });

    await processEvent(
      fakeEvent(
        "customer.subscription.updated",
        fakeSubscription({ customer: "cus_test_1", status: "unpaid" }),
        t + 1,
      ),
    );
    expect(await getEntitlements(u.id)).toMatchObject({
      plan: "free",
      paymentIssue: false,
    });
  });

  it("kraj perioda je najkasniji kraj među stavkama pretplate", async () => {
    await userWithCustomer();
    const sub = fakeSubscription({
      customer: "cus_test_1",
      status: "active",
      periodEnd: now() + 100,
    });
    sub.items.data.push({
      ...sub.items.data[0]!,
      id: "si_2",
      current_period_end: now() + 5000,
    });
    await processEvent(fakeEvent("customer.subscription.created", sub));
    const row = await db.query.subscription.findFirst();
    expect(Math.round(row!.currentPeriodEnd!.getTime() / 1000)).toBe(
      sub.items.data[1]!.current_period_end,
    );
  });

  it("vlasnik iz metadata ima prednost; bez metadata koristi se veza sa customer-om", async () => {
    const a = await userWithCustomer("cus_a");
    const b = await createUser();
    await processEvent(
      fakeEvent(
        "customer.subscription.created",
        fakeSubscription({
          id: "sub_b",
          customer: "cus_nepoznat",
          status: "active",
          userId: b.id,
        }),
      ),
    );
    await processEvent(
      fakeEvent(
        "customer.subscription.created",
        fakeSubscription({ id: "sub_a", customer: "cus_a", status: "active" }),
      ),
    );
    expect((await getEntitlements(a.id)).plan).toBe("pro");
    expect((await getEntitlements(b.id)).plan).toBe("pro");
  });

  it("nepoznat vlasnik: greška i događaj NIJE zabeležen, pa Stripe-ov retry može da uspe", async () => {
    const ev = fakeEvent(
      "customer.subscription.created",
      fakeSubscription({ customer: "cus_niciji", status: "active" }),
    );
    await expect(processEvent(ev)).rejects.toThrow(/Nepoznat vlasnik/);
    expect(await db.$count(stripeEvent)).toBe(0);
    expect(await db.$count(subscription)).toBe(0);

    // Veza stiže kasnije (npr. checkout.session.completed), retry istog događaja uspeva.
    const u = await createUser();
    await db
      .insert(billingCustomer)
      .values({ userId: u.id, stripeCustomerId: "cus_niciji" });
    expect(await processEvent(ev)).toBe("processed");
    expect((await getEntitlements(u.id)).plan).toBe("pro");
  });

  it("checkout.session.completed povezuje korisnika i customer-a", async () => {
    const u = await createUser();
    await processEvent(
      fakeEvent("checkout.session.completed", {
        id: "cs_1",
        client_reference_id: u.id,
        customer: "cus_novi",
      }),
    );
    const row = await db.query.billingCustomer.findFirst({
      where: eq(billingCustomer.userId, u.id),
    });
    expect(row!.stripeCustomerId).toBe("cus_novi");
  });

  it("nepoznati tipovi se beleže i ignorišu", async () => {
    expect(await processEvent(fakeEvent("invoice.paid", { id: "in_1" }))).toBe(
      "ignored",
    );
    expect(await db.$count(stripeEvent)).toBe(1);
  });
});

describe("webhook: HTTP ruta", () => {
  it("prihvata ispravno potpisan događaj", async () => {
    const u = await userWithCustomer();
    const ev = fakeEvent(
      "customer.subscription.created",
      fakeSubscription({ customer: "cus_test_1", status: "active" }),
    );
    const res = await webhook(signedWebhookRequest(ev));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, outcome: "processed" });
    expect((await getEntitlements(u.id)).plan).toBe("pro");
  });

  it("odbija pogrešan potpis, nedostajući potpis i izmenjeno telo", async () => {
    const ev = fakeEvent(
      "customer.subscription.created",
      fakeSubscription({ customer: "c", status: "active" }),
    );
    expect(
      (await webhook(signedWebhookRequest(ev, "whsec_pogresan"))).status,
    ).toBe(400);

    const noSig = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      body: JSON.stringify(ev),
    });
    expect((await webhook(noSig)).status).toBe(400);

    const signed = signedWebhookRequest(ev);
    const tampered = new Request(signed.url, {
      method: "POST",
      headers: signed.headers,
      body: JSON.stringify({ ...ev, type: "customer.subscription.deleted" }),
    });
    expect((await webhook(tampered)).status).toBe(400);
    expect(await db.$count(stripeEvent)).toBe(0);
  });

  it("greška u obradi vraća 500 (Stripe ponavlja isporuku)", async () => {
    const ev = fakeEvent(
      "customer.subscription.created",
      fakeSubscription({ customer: "cus_niciji", status: "active" }),
    );
    expect((await webhook(signedWebhookRequest(ev))).status).toBe(500);
  });
});

describe("checkout i portal", () => {
  let stripe: Stripe;
  beforeEach(() => {
    stripe = getStripe();
  });
  afterEach(() => vi.restoreAllMocks());

  it("pravi jednog customer-a po korisniku i prosleđuje userId u pretplatu", async () => {
    const u = await createUser();
    const customers = vi.spyOn(stripe.customers, "create").mockResolvedValue({
      id: "cus_iz_stripe",
    } as Stripe.Response<Stripe.Customer>);
    const sessions = vi
      .spyOn(stripe.checkout.sessions, "create")
      .mockResolvedValue({
        url: "https://checkout.stripe.test/s",
      } as Stripe.Response<Stripe.Checkout.Session>);

    const api = await callerFor(u.cookie);
    expect(await api.billing.createCheckout()).toEqual({
      url: "https://checkout.stripe.test/s",
    });
    await api.billing.createCheckout();

    expect(customers).toHaveBeenCalledTimes(1);
    expect(customers.mock.calls[0]![1]).toEqual({
      idempotencyKey: `customer-create:${u.id}`,
    });
    const params = sessions.mock.calls[0]![0]!;
    expect(params).toMatchObject({
      mode: "subscription",
      customer: "cus_iz_stripe",
      client_reference_id: u.id,
      subscription_data: { metadata: { userId: u.id } },
      line_items: [{ price: "price_test_pro", quantity: 1 }],
    });
    expect(params.success_url).toBe(
      "http://localhost:3000/billing?status=success",
    );
  });

  it("korisnik sa aktivnom pretplatom ne može u novi checkout", async () => {
    const u = await userWithCustomer();
    await processEvent(
      fakeEvent(
        "customer.subscription.created",
        fakeSubscription({ customer: "cus_test_1", status: "active" }),
      ),
    );
    const sessions = vi.spyOn(stripe.checkout.sessions, "create");
    await expect(
      (await callerFor(u.cookie)).billing.createCheckout(),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(sessions).not.toHaveBeenCalled();
  });

  it("portal traži postojećeg customer-a", async () => {
    const api = await callerFor((await createUser()).cookie);
    await expect(api.billing.createPortal()).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("status vraća plan i datum obnove", async () => {
    const u = await userWithCustomer();
    expect(await (await callerFor(u.cookie)).billing.status()).toMatchObject({
      enabled: true,
      plan: "free",
    });
    await processEvent(
      fakeEvent(
        "customer.subscription.created",
        fakeSubscription({
          customer: "cus_test_1",
          status: "active",
          cancelAtPeriodEnd: true,
        }),
      ),
    );
    const s = await (await callerFor(u.cookie)).billing.status();
    expect(s).toMatchObject({
      enabled: true,
      plan: "pro",
      cancelAtPeriodEnd: true,
    });
    expect(s.enabled && s.currentPeriodEnd).toBeInstanceOf(Date);
  });
});
