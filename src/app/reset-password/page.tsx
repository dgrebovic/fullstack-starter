import Link from "next/link";

import { ResetPasswordForm } from "./reset-form";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Nova lozinka</h1>
      {!token || error ? (
        <p role="alert">
          Link je istekao ili je već iskorišćen.{" "}
          <Link href="/forgot-password" className="underline">
            Zatraži novi
          </Link>
          .
        </p>
      ) : (
        <ResetPasswordForm token={token} />
      )}
    </main>
  );
}
