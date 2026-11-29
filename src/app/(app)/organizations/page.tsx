import { type Metadata } from "next";

import { OrganizationManager } from "~/modules/organizations/components/organization-manager";
import { requireSession } from "~/server/better-auth/server";

export const metadata: Metadata = { title: "Organizacije" };

/** [module:organizations] */
export default async function OrganizationsPage() {
  const session = await requireSession();
  return <OrganizationManager userId={session.user.id} />;
}
