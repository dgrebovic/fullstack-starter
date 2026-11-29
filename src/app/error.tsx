"use client";

import { useEffect } from "react"; // [module:monitoring]

import { Button } from "~/components/ui/button";
import { reportClientError } from "~/modules/monitoring/client"; // [module:monitoring]

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => reportClientError(error), [error]); // [module:monitoring]

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">
        Stranica nije mogla da se učita
      </h1>
      <p className="text-muted-foreground">
        Pokušaj ponovo. Ako se greška ponavlja, prijavi je uz ovaj kod:{" "}
        <code className="bg-muted rounded px-1">
          {error.digest ?? "nepoznat"}
        </code>
      </p>
      <div>
        <Button onClick={reset}>Pokušaj ponovo</Button>
      </div>
    </main>
  );
}
