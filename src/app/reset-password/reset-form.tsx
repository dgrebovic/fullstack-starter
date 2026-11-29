"use client";

import { formString } from "~/lib/form";
import Link from "next/link";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { authErrorMessage } from "~/lib/auth-errors";
import { authClient } from "~/server/better-auth/client";

export function ResetPasswordForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(form: FormData) {
    const password = formString(form, "password", { trim: false });
    if (password !== formString(form, "confirm", { trim: false })) {
      return setError("Lozinke se ne poklapaju.");
    }
    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({
      newPassword: password,
      token,
    });
    setPending(false);
    if (error) return setError(authErrorMessage(error));
    setDone(true);
  }

  if (done) {
    return (
      <p role="status">
        Lozinka je promenjena i sve ostale sesije su odjavljene.{" "}
        <Link href="/" className="underline">
          Prijavi se
        </Link>
        .
      </p>
    );
  }

  return (
    <form action={onSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="password">Nova lozinka</Label>
        <Input
          id="password"
          name="password"
          type="password"
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm">Ponovi lozinku</Label>
        <Input
          id="confirm"
          name="confirm"
          type="password"
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          required
        />
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={pending}>
        Sačuvaj lozinku
      </Button>
    </form>
  );
}
