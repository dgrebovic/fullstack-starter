import * as Sentry from "@sentry/nextjs";

import { env } from "~/env";
import { setErrorReporter } from "~/server/logger";
import { sentryDataCollection } from "./privacy";

/**
 * [module:monitoring] Sentry na serveru. Poziva se iz instrumentation.ts samo kad je
 * SENTRY_DSN postavljen. Logger.error automatski šalje događaj u Sentry.
 */
export function initServerMonitoring() {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
    dataCollection: sentryDataCollection(),
  });

  setErrorReporter((msg, data) => {
    const err = data?.error as
      { name?: string; message?: string; stack?: string } | undefined;
    if (err?.message) {
      const e = new Error(err.message);
      e.name = err.name ?? "Error";
      if (err.stack) e.stack = err.stack;
      Sentry.captureException(e, {
        tags: { event: msg },
        extra: { ...data, error: undefined },
      });
    } else {
      Sentry.captureMessage(msg, { level: "error", extra: data });
    }
  });
}
