"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { authClient } from "~/server/better-auth/client";

type Invitation = {
  organizationName: string;
  inviterEmail: string;
  role: string;
};

export function AcceptInvitation({ invitationId }: { invitationId: string }) {
  const router = useRouter();
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void authClient.organization
      .getInvitation({ query: { id: invitationId } })
      .then(({ data, error }) => {
        if (error || !data)
          return setError(
            "Poziv ne postoji, istekao je ili nije upućen ovom nalogu.",
          );
        setInvitation({
          organizationName: data.organizationName,
          inviterEmail: data.inviterEmail,
          role: data.role,
        });
      });
  }, [invitationId]);

  async function respond(accept: boolean) {
    setPending(true);
    const { error } = accept
      ? await authClient.organization.acceptInvitation({ invitationId })
      : await authClient.organization.rejectInvitation({ invitationId });
    setPending(false);
    if (error) return setError("Odgovor na poziv nije uspeo. Pokušaj ponovo.");
    router.push(accept ? "/organizations" : "/dashboard");
    router.refresh();
  }

  if (error) {
    return (
      <p role="alert" className="text-destructive">
        {error}
      </p>
    );
  }
  if (!invitation)
    return <p className="text-muted-foreground">Učitavam poziv…</p>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        Poziv u {invitation.organizationName}
      </h1>
      <p>
        {invitation.inviterEmail} te poziva sa ulogom „{invitation.role}“.
      </p>
      <div className="flex gap-2">
        <Button disabled={pending} onClick={() => respond(true)}>
          Prihvati poziv
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => respond(false)}
        >
          Odbij
        </Button>
      </div>
    </div>
  );
}
