"use client";

import { useEffect } from "react"; // [module:monitoring]

import { reportClientError } from "~/modules/monitoring/client"; // [module:monitoring]

/** Greška u root layout-u: zamenjuje ceo dokument, pa nema stilova iz globals.css. */
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => reportClientError(error), [error]); // [module:monitoring]

  return (
    <html lang="sr">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          padding: "3rem 1.5rem",
          maxWidth: 480,
          margin: "0 auto",
        }}
      >
        <h1>Aplikacija nije mogla da se učita</h1>
        <p>
          Osveži stranicu. Ako se greška ponavlja, prijavi kod:{" "}
          {error.digest ?? "nepoznat"}
        </p>
      </body>
    </html>
  );
}
