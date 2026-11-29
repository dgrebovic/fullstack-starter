"use client";

import { formString } from "~/lib/form";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authErrorMessage } from "~/lib/auth-errors";
import { authClient } from "~/server/better-auth/client";
import { api } from "~/trpc/react";

function slugify(name: string) {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "dj")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${base || "org"}-${Math.random().toString(36).slice(2, 7)}`;
}

/** [module:organizations] Upravljanje kroz Better Auth klijent; prava proverava server. */
export function OrganizationManager({ userId }: { userId: string }) {
  const router = useRouter();
  const utils = api.useUtils();
  const { data: orgs, refetch: refetchOrgs } =
    authClient.useListOrganizations();
  const { data: active, refetch: refetchActive } =
    authClient.useActiveOrganization();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const myRole = active?.members.find((m) => m.userId === userId)?.role;
  const canManage = myRole === "owner" || myRole === "admin";

  async function run(
    fn: () => Promise<{ error: { code?: string; status?: number } | null }>,
    success?: string,
  ) {
    setError(null);
    setNotice(null);
    const { error } = await fn();
    if (error) {
      setError(authErrorMessage(error));
      return false;
    }
    if (success) setNotice(success);
    await Promise.all([
      refetchOrgs(),
      refetchActive(),
      utils.organization.invalidate(),
    ]);
    router.refresh();
    return true;
  }

  return (
    <div className="space-y-10">
      <section className="space-y-4" aria-labelledby="orgs-heading">
        <h1 id="orgs-heading" className="text-xl font-semibold">
          Organizacije
        </h1>
        {orgs && orgs.length > 0 ? (
          <ul className="divide-border border-border divide-y rounded-md border">
            {orgs.map((o) => (
              <li
                key={o.id}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <span>{o.name}</span>
                {active?.id === o.id ? (
                  <span className="text-muted-foreground text-sm">Aktivna</span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      run(() =>
                        authClient.organization.setActive({
                          organizationId: o.id,
                        }),
                      )
                    }
                  >
                    Izaberi
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
            Nisi član nijedne organizacije.
          </p>
        )}

        <form
          className="flex flex-wrap items-end gap-2"
          action={async (form) => {
            const name = formString(form, "name");
            if (!name) return;
            await run(
              () =>
                authClient.organization.create({ name, slug: slugify(name) }),
              `Organizacija „${name}“ je napravljena.`,
            );
          }}
        >
          <div className="flex-1 space-y-2">
            <Label htmlFor="org-name">Nova organizacija</Label>
            <Input
              id="org-name"
              name="name"
              required
              maxLength={100}
              placeholder="Naziv"
            />
          </div>
          <Button type="submit">Napravi</Button>
        </form>
      </section>

      {active && (
        <section className="space-y-4" aria-labelledby="members-heading">
          <h2 id="members-heading" className="text-lg font-semibold">
            Članovi: {active.name}
          </h2>
          <ul className="divide-border border-border divide-y rounded-md border">
            {active.members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <span className="min-w-0">
                  <span className="block truncate">{m.user.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {m.user.email}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-muted-foreground text-sm">
                    {m.role}
                  </span>
                  {canManage && m.userId !== userId && m.role !== "owner" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Ukloni ${m.user.name}`}
                      onClick={() =>
                        run(() =>
                          authClient.organization.removeMember({
                            memberIdOrEmail: m.id,
                          }),
                        )
                      }
                    >
                      Ukloni
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>

          {canManage && (
            <form
              className="flex flex-wrap items-end gap-2"
              action={async (form) => {
                const email = formString(form, "email");
                const role =
                  formString(form, "role") === "admin" ? "admin" : "member";
                await run(
                  () => authClient.organization.inviteMember({ email, role }),
                  `Poziv je poslat na ${email}.`,
                );
              }}
            >
              <div className="flex-1 space-y-2">
                <Label htmlFor="invite-email">Pozovi člana</Label>
                <Input
                  id="invite-email"
                  name="email"
                  type="email"
                  required
                  placeholder="email@primer.com"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="invite-role">Uloga</Label>
                <select
                  id="invite-role"
                  name="role"
                  className="border-border bg-background h-10 rounded-md border px-3 text-sm"
                  defaultValue="member"
                >
                  <option value="member">Član</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <Button type="submit">Pošalji poziv</Button>
            </form>
          )}
        </section>
      )}

      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
