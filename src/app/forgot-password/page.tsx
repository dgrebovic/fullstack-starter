"use client";

import { formString } from "~/lib/form";
import Link from "next/link";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authErrorMessage } from "~/lib/auth-errors";
import { authClient } from "~/server/better-auth/client";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(form: FormData) {
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({
      email: formString(form, "email"),
      redirectTo: "/reset-password",
    });
    setPending(false);
    // Isti odgovor bez obzira da li nalog postoji: ne otkrivamo registrovane adrese.
    if (error?.status === 429) return setError(authErrorMessage(error));
    setSent(true);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">
        Zaboravljena lozinka
      </h1>
      {sent ? (
        <p role="status">
          Ako nalog sa tom adresom postoji, poslali smo link za novu lozinku.
          Link važi sat vremena.
        </p>
      ) : (
        <form action={onSubmit} className="space-y-4">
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
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={pending}>
            Pošalji link
          </Button>
        </form>
      )}
      <Link href="/" className="text-muted-foreground text-sm hover:underline">
        Nazad na prijavu
      </Link>
    </main>
  );
}
