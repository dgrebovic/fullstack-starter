/**
 * [module:monitoring] Sentry u browseru, samo kad je NEXT_PUBLIC_SENTRY_DSN postavljen.
 * Dinamički import: bez DSN-a Sentry kod se ne preuzima.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  void Promise.all([
    import("@sentry/nextjs"),
    import("~/modules/monitoring/privacy"),
  ]).then(([Sentry, { sentryDataCollection }]) => {
    Sentry.init({
      dsn,
      tracesSampleRate: 0.1,
      dataCollection: sentryDataCollection(),
    });
  });
}
