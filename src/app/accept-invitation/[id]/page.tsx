import { redirect } from "next/navigation";

import { AcceptInvitation } from "~/modules/organizations/components/accept-invitation";
import { getSession } from "~/server/better-auth/server";

/** [module:organizations] Link iz emaila pozivnice. */
export default async function AcceptInvitationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session)
    redirect(`/?next=${encodeURIComponent(`/accept-invitation/${id}`)}`);

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6 py-16">
      <AcceptInvitation invitationId={id} />
    </main>
  );
}
