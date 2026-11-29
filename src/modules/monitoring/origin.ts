/**
 * Origin iz Sentry DSN-a (https://<key>@o123.ingest.sentry.io/456 → https://o123.ingest.sentry.io),
 * za CSP connect-src. Bez zavisnosti: koristi ga middleware (edge runtime).
 */
export function sentryOrigin(dsn: string | undefined) {
  if (!dsn) return null;
  try {
    return new URL(dsn).origin;
  } catch {
    return null;
  }
}
