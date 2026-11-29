/**
 * Env validacija se izvršava pri build-u. Za Docker build bez tajni: SKIP_ENV_VALIDATION=1
 */
import "./src/env.js";

const isProd = process.env.NODE_ENV === "production";

/** CSP postavlja src/middleware.ts (zahteva nonce po zahtevu); ovde su statička zaglavlja. */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  ...(isProd
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains",
        },
      ]
    : []),
];

/** @type {import("next").NextConfig} */
const config = {
  output: "standalone",
  poweredByHeader: false,
  // [module:jobs] pg drajver ne treba bundlovati (opcioni native modul).
  serverExternalPackages: ["pg-boss", "pg"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

let finalConfig = config;

// [module:monitoring] start
/**
 * Sentry build plugin (upload source mapa) samo kad postoji token.
 * Prijavljivanje grešaka radi i bez njega, ali sa minifikovanim stack trace-ovima.
 */
/** @param {import("next").NextConfig} cfg */
async function withMonitoring(cfg) {
  if (!process.env.SENTRY_AUTH_TOKEN) return cfg;
  const { withSentryConfig } = await import("@sentry/nextjs/config");
  return withSentryConfig(cfg, {
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    authToken: process.env.SENTRY_AUTH_TOKEN,
    silent: !process.env.CI,
    widenClientFileUpload: true,
  });
}

finalConfig = await withMonitoring(finalConfig);
// [module:monitoring] end

export default finalConfig;
