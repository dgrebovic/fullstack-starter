"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authErrorMessage } from "~/lib/auth-errors";
import { formString } from "~/lib/form";
import { authClient } from "~/server/better-auth/client";

type Mode = "sign-in" | "sign-up";

export function AuthForm({
  githubEnabled,
  next,
  verificationRequired,
}: {
  githubEnabled: boolean;
  /** Već provereno sa safeRedirect na serveru. */
  next: string;
  verificationRequired: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(form: FormData) {
    setPending(true);
    setError(null);
    setNotice(null);
    const email = formString(form, "email");
    const password = formString(form, "password", { trim: false });
    // Posle klika na link iz emaila korisnik se vraća tamo gde je krenuo.
    const callbackURL = next;

    if (mode === "sign-up") {
      const { error } = await authClient.signUp.email({
        email,
        password,
        name: formString(form, "name"),
        callbackURL,
      });
      setPending(false);
      if (error) return setError(authErrorMessage(error));
      if (verificationRequired) {
        setMode("sign-in");
        return setNotice(
          `Poslali smo link za potvrdu na ${email}. Otvori ga da završiš registraciju.`,
        );
      }
    } else {
      const { error } = await authClient.signIn.email({
        email,
        password,
        callbackURL,
      });
      setPending(false);
      if (error) return setError(authErrorMessage(error));
    }

    router.push(next);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        {mode === "sign-in" ? "Prijava" : "Napravi nalog"}
      </h1>

      {notice && (
        <p
          role="status"
          className="border-border bg-muted rounded-md border p-3 text-sm"
        >
          {notice}
        </p>
      )}

      <form action={onSubmit} className="space-y-4">
        {mode === "sign-up" && (
          <div className="space-y-2">
            <Label htmlFor="name">Ime</Label>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              required
              maxLength={100}
            />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between">
            <Label htmlFor="password">Lozinka</Label>
            {mode === "sign-in" && (
              <Link
                href="/forgot-password"
                className="text-muted-foreground text-sm hover:underline"
              >
                Zaboravljena lozinka?
              </Link>
            )}
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            minLength={8}
            maxLength={128}
            autoComplete={
              mode === "sign-up" ? "new-password" : "current-password"
            }
            required
          />
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {mode === "sign-in" ? "Prijavi se" : "Napravi nalog"}
        </Button>
      </form>

      {githubEnabled && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() =>
            authClient.signIn.social({ provider: "github", callbackURL: next })
          }
        >
          Nastavi preko GitHub-a
        </Button>
      )}

      <p className="text-muted-foreground text-sm">
        {mode === "sign-in" ? "Nemaš nalog?" : "Već imaš nalog?"}{" "}
        <Button
          variant="link"
          className="h-auto p-0"
          onClick={() => {
            setError(null);
            setNotice(null);
            setMode(mode === "sign-in" ? "sign-up" : "sign-in");
          }}
        >
          {mode === "sign-in" ? "Napravi nalog" : "Prijavi se"}
        </Button>
      </p>
    </div>
  );
}
