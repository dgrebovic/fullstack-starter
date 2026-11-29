import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

/**
 * JEDINO mesto gde se definišu i validiraju env varijable.
 * Moduli čitaju konfiguraciju isključivo odavde (nikad direktno process.env).
 * Međuzavisnosti (npr. EMAIL_PROVIDER=resend traži RESEND_API_KEY) proverava
 * src/server/config-check.ts pri startu servera i workera.
 */
const isProd = process.env.NODE_ENV === "production";

/** @param {boolean} fallback */
const bool = (fallback) =>
  z
    .enum(["true", "false", "1", "0"])
    .default(fallback ? "true" : "false")
    .transform((v) => v === "true" || v === "1");

/** @param {string} fallback */
const csv = (fallback) =>
  z
    .string()
    .default(fallback)
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );

export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).optional(),

    // ── Baza ──────────────────────────────────────────────────────────────
    DATABASE_URL: z.string().url(),

    // ── Auth ──────────────────────────────────────────────────────────────
    BETTER_AUTH_SECRET: isProd
      ? z.string().min(32)
      : z.string().min(32).optional(),
    /** Javni URL aplikacije. Koristi se i za linkove u emailovima i Stripe redirect-e. */
    BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
    BETTER_AUTH_GITHUB_CLIENT_ID: z.string().optional(),
    BETTER_AUTH_GITHUB_CLIENT_SECRET: z.string().optional(),
    /** required: prijava tek posle potvrde emaila. optional: šalje se, ali ne blokira. */
    /** Zaglavlje sa IP adresom klijenta koje postavlja TVOJ proxy (bez proxy-ja klijent ga
     *  može lažirati). Koriste ga auth (IP sesija, limiti) i rate-limit modul. */
    TRUSTED_IP_HEADER: z.string().default("x-forwarded-for"),
    AUTH_EMAIL_VERIFICATION: z
      .enum(["required", "optional"])
      .default("required"),

    // ── email (infrastruktura) ─────────────────────────────────
    // U produkciji izbor je obavezan, da se reset lozinke ne bi tiho "slao" u konzolu.
    EMAIL_PROVIDER: isProd
      ? z.enum(["resend", "console"])
      : z.enum(["resend", "console"]).default("console"),
    EMAIL_FROM: z.string().default("App <noreply@example.com>"),
    RESEND_API_KEY: z.string().optional(),
    /** console provajder upisuje poruke ovde (pregled na /dev/mail). */
    EMAIL_OUTBOX_DIR: z.string().default(".data/outbox"),

    // ── jobs (infrastruktura) ─────────────────────────────────
    /** inline: izvršava se u istom procesu (dev, testovi, serverless).
     *  pgboss: trajni red u Postgres-u + zaseban worker (npm run worker). */
    JOBS_DRIVER: z.enum(["inline", "pgboss"]).default("inline"),

    // ── [module:storage] start ──────────────────────────────────────
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    STORAGE_LOCAL_DIR: z.string().default(".data/uploads"),
    S3_BUCKET: z.string().optional(),
    S3_REGION: z.string().default("auto"),
    /** Za R2/MinIO/Backblaze. Prazno = AWS. */
    S3_ENDPOINT: z.string().url().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: bool(false),
    UPLOAD_MAX_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(10 * 1024 * 1024),
    UPLOAD_ALLOWED_TYPES: csv(
      "image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain",
    ),
    // [module:storage] end

    // ── [module:realtime] start ──────────────────────────────────────
    REALTIME_ENABLED: bool(true),
    // [module:realtime] end

    // ── [module:billing] start ──────────────────────────────────────
    // Modul je aktivan samo kad su sva tri postavljena.
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    STRIPE_PRICE_ID: z.string().optional(),
    // [module:billing] end

    // ── [module:monitoring] start ──────────────────────────────────────
    SENTRY_DSN: z.string().url().optional(),
    SENTRY_ENVIRONMENT: z.string().optional(),
    SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
    // [module:monitoring] end

    // ── [module:rate-limit] start ──────────────────────────────────────
    RATE_LIMIT_ENABLED: bool(true),
    /** memory: jedna instanca. database: deljeno između instanci. */
    RATE_LIMIT_DRIVER: z.enum(["memory", "database"]).default("database"),
    // [module:rate-limit] end

    // ── Bezbednost ────────────────────────────────────────────────────────
    CSP_MODE: z.enum(["enforce", "report-only", "off"]).default("enforce"),
  },

  client: {
    NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional(), // [module:monitoring]
  },

  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    LOG_LEVEL: process.env.LOG_LEVEL,
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    BETTER_AUTH_GITHUB_CLIENT_ID: process.env.BETTER_AUTH_GITHUB_CLIENT_ID,
    BETTER_AUTH_GITHUB_CLIENT_SECRET:
      process.env.BETTER_AUTH_GITHUB_CLIENT_SECRET,
    AUTH_EMAIL_VERIFICATION: process.env.AUTH_EMAIL_VERIFICATION,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    EMAIL_FROM: process.env.EMAIL_FROM,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_OUTBOX_DIR: process.env.EMAIL_OUTBOX_DIR,
    JOBS_DRIVER: process.env.JOBS_DRIVER,
    STORAGE_DRIVER: process.env.STORAGE_DRIVER, // [module:storage]
    STORAGE_LOCAL_DIR: process.env.STORAGE_LOCAL_DIR, // [module:storage]
    S3_BUCKET: process.env.S3_BUCKET, // [module:storage]
    S3_REGION: process.env.S3_REGION, // [module:storage]
    S3_ENDPOINT: process.env.S3_ENDPOINT, // [module:storage]
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID, // [module:storage]
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY, // [module:storage]
    S3_FORCE_PATH_STYLE: process.env.S3_FORCE_PATH_STYLE, // [module:storage]
    UPLOAD_MAX_BYTES: process.env.UPLOAD_MAX_BYTES, // [module:storage]
    UPLOAD_ALLOWED_TYPES: process.env.UPLOAD_ALLOWED_TYPES, // [module:storage]
    REALTIME_ENABLED: process.env.REALTIME_ENABLED, // [module:realtime]
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY, // [module:billing]
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET, // [module:billing]
    STRIPE_PRICE_ID: process.env.STRIPE_PRICE_ID, // [module:billing]
    SENTRY_DSN: process.env.SENTRY_DSN, // [module:monitoring]
    SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT, // [module:monitoring]
    SENTRY_TRACES_SAMPLE_RATE: process.env.SENTRY_TRACES_SAMPLE_RATE, // [module:monitoring]
    RATE_LIMIT_ENABLED: process.env.RATE_LIMIT_ENABLED, // [module:rate-limit]
    RATE_LIMIT_DRIVER: process.env.RATE_LIMIT_DRIVER, // [module:rate-limit]
    TRUSTED_IP_HEADER: process.env.TRUSTED_IP_HEADER,
    CSP_MODE: process.env.CSP_MODE,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN, // [module:monitoring]
  },
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
});
