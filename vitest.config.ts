import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = fileURLToPath(new URL("./src", import.meta.url));
const stub = fileURLToPath(
  new URL("./tests/helpers/server-only-stub.ts", import.meta.url),
);

/** Zajednička env za testove. Svaki projekat dodaje svoje (npr. test bazu). */
const baseEnv = {
  NODE_ENV: "test" as const,
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0123",
  BETTER_AUTH_URL: "http://localhost:3000",
  EMAIL_PROVIDER: "console",
  JOBS_DRIVER: "inline",
  STORAGE_DRIVER: "local", // [module:storage]
  REALTIME_ENABLED: "true", // [module:realtime]
  STRIPE_SECRET_KEY: "sk_test_fake", // [module:billing]
  STRIPE_WEBHOOK_SECRET: "whsec_test_fake", // [module:billing]
  STRIPE_PRICE_ID: "price_test_pro", // [module:billing]
  RATE_LIMIT_ENABLED: "true", // [module:rate-limit]
  RATE_LIMIT_DRIVER: "database", // [module:rate-limit]
  LOG_LEVEL: "error",
};

const resolve = {
  alias: {
    "~": src,
    // "server-only" baca grešku van React Server okruženja; u testovima je bezopasan.
    "server-only": stub,
  },
};

export default defineConfig({
  resolve,
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/app/**",
        "src/**/components/**",
        "src/**/client.ts",
        "src/instrumentation*.ts",
      ],
      reporter: ["text-summary", "html"],
      // Pragovi štite od tihog pada pokrivenosti; podigni ih kako projekat raste.
      thresholds: { lines: 78, functions: 75, branches: 68, statements: 76 },
    },
    projects: [
      {
        resolve,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          environment: "node",
          env: {
            ...baseEnv,
            // Konekcija se ne otvara dok se ne izvrši upit; unit testovi ne diraju bazu.
            DATABASE_URL:
              "postgresql://postgres:postgres@localhost:5432/unused",
          },
        },
      },
      {
        resolve,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/helpers/global-setup.ts"],
          setupFiles: ["tests/helpers/integration-setup.ts"],
          // Jedna baza za sve fajlove: pokreću se redom, a tabele se prazne pre svakog testa.
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 30_000,
          env: {
            ...baseEnv,
            DATABASE_URL:
              process.env.TEST_DATABASE_URL ??
              "postgresql://postgres:postgres@localhost:5432/app_test",
            EMAIL_OUTBOX_DIR: ".data/test/outbox",
            STORAGE_LOCAL_DIR: ".data/test/uploads", // [module:storage]
          },
        },
      },
    ],
  },
});
