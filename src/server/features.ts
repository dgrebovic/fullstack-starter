import { env } from "~/env";

/**
 * Šta je uključeno u ovoj instalaciji, izvedeno iz env-a (jedini izvor istine).
 * UI i serverski kod pitaju ovaj objekat, ne env direktno, da bi pravilo
 * "kada je modul aktivan" postojalo na jednom mestu.
 */
export const features = {
  emailVerificationRequired: env.AUTH_EMAIL_VERIFICATION === "required",
  github: Boolean(
    env.BETTER_AUTH_GITHUB_CLIENT_ID && env.BETTER_AUTH_GITHUB_CLIENT_SECRET,
  ),
  /** Pregled poslatih emailova na /dev/mail (samo razvoj, console provajder). */
  devMailbox: env.EMAIL_PROVIDER === "console" && env.NODE_ENV !== "production",
  realtime: env.REALTIME_ENABLED, // [module:realtime]
  // [module:billing] start
  billing: Boolean(
    env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.STRIPE_PRICE_ID,
  ),
  // [module:billing] end
  monitoring: Boolean(env.SENTRY_DSN), // [module:monitoring]
  rateLimit: env.RATE_LIMIT_ENABLED, // [module:rate-limit]
} as const;

export type Features = typeof features;

/** Javni URL aplikacije, bez završne kose crte. */
export const appUrl = env.BETTER_AUTH_URL.replace(/\/$/, "");
