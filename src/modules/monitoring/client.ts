/** [module:monitoring] Prijava greške iz klijentskog koda; bez DSN-a ne radi ništa. */
export function reportClientError(error: unknown) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  void import("@sentry/nextjs").then((Sentry) =>
    Sentry.captureException(error),
  );
}
