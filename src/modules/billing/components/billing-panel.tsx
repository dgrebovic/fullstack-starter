"use client";

import { Button } from "~/components/ui/button";
import { api } from "~/trpc/react";

/** [module:billing] Stanje dolazi iz baze koju ažuriraju webhook-ovi, ne iz redirect-a. */
export function BillingPanel({ returnStatus }: { returnStatus?: string }) {
  const status = api.billing.status.useQuery(undefined, {
    // Posle povratka sa Checkout-a webhook može kasniti par sekundi.
    refetchInterval: (q) =>
      returnStatus === "success" &&
      q.state.data?.enabled &&
      q.state.data.plan === "free"
        ? 2000
        : false,
  });
  const checkout = api.billing.createCheckout.useMutation({
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const portal = api.billing.createPortal.useMutation({
    onSuccess: ({ url }) => window.location.assign(url),
  });

  const data = status.data;
  if (!data) return <p className="text-muted-foreground">Učitavam…</p>;
  if (!data.enabled) return <p>Plaćanja nisu uključena.</p>;

  return (
    <section className="space-y-4" aria-labelledby="billing-heading">
      <h1 id="billing-heading" className="text-xl font-semibold">
        Pretplata
      </h1>
      {returnStatus === "success" && data.plan === "free" && (
        <p role="status">Plaćanje je primljeno. Aktiviramo pretplatu…</p>
      )}
      {returnStatus === "cancelled" && (
        <p role="status">Plaćanje je otkazano. Ništa nije naplaćeno.</p>
      )}
      {data.paymentIssue && (
        <p role="alert" className="text-destructive">
          Poslednja naplata nije uspela. Ažuriraj način plaćanja da ne izgubiš
          pristup.
        </p>
      )}

      <p>
        Trenutni plan:{" "}
        <strong>{data.plan === "pro" ? "Pro" : "Besplatni"}</strong>
        {data.currentPeriodEnd && (
          <>
            {" "}
            · {data.cancelAtPeriodEnd ? "ističe" : "obnavlja se"}{" "}
            {new Date(data.currentPeriodEnd).toLocaleDateString("sr-Latn")}
          </>
        )}
      </p>

      {data.plan === "free" ? (
        <Button disabled={checkout.isPending} onClick={() => checkout.mutate()}>
          Pređi na Pro
        </Button>
      ) : (
        <Button
          variant="outline"
          disabled={portal.isPending}
          onClick={() => portal.mutate()}
        >
          Upravljaj pretplatom
        </Button>
      )}
      {(checkout.error ?? portal.error) && (
        <p role="alert" className="text-destructive text-sm">
          {(checkout.error ?? portal.error)?.message}
        </p>
      )}
    </section>
  );
}
