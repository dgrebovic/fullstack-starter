import { type Metadata } from "next";
import { notFound } from "next/navigation";

import { BillingPanel } from "~/modules/billing/components/billing-panel";
import { requireSession } from "~/server/better-auth/server";
import { features } from "~/server/features";

export const metadata: Metadata = { title: "Pretplata" };

/** [module:billing] */
export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireSession();
  if (!features.billing) notFound();
  const { status } = await searchParams;
  return <BillingPanel returnStatus={status} />;
}
