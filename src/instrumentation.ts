import type { Instrumentation } from "next"; // [module:monitoring]

/**
 * Pokreće se jednom pri startu servera.
 * Edge runtime (middleware) ne učitava ništa od ovoga.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Pogrešna kombinacija env varijabli obara start, umesto da se otkrije pri prvom emailu.
  // Proces se gasi: polu-živ server koji na sve vraća 500 je gori od jasnog pada.
  const { assertValidConfig } = await import("~/server/config-check");
  try {
    assertValidConfig();
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }

  // [module:monitoring] start
  if (process.env.SENTRY_DSN) {
    const { initServerMonitoring } =
      await import("~/modules/monitoring/server");
    initServerMonitoring();
  }
  // [module:monitoring] end
}

// [module:monitoring] start
// Neuhvaćene greške u renderovanju, rutama i server akcijama.
export const onRequestError: Instrumentation.onRequestError = async (
  ...args
) => {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(...args);
};
// [module:monitoring] end
