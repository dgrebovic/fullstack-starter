import { NextResponse, type NextRequest } from "next/server";

import { env } from "~/env";
import { sentryOrigin } from "~/modules/monitoring/origin"; // [module:monitoring]
import { s3BrowserOrigin } from "~/modules/storage/origin"; // [module:storage]
import { buildCsp, type CspSources } from "~/server/security/csp";

/**
 * Postavlja CSP sa nonce-om. Next.js automatski dodaje nonce svojim skriptama kad ga
 * pročita iz zaglavlja zahteva; zato se sve stranice renderuju dinamički (root layout).
 */
function sourcesFromEnv(): CspSources {
  const sources: CspSources = { connect: [], img: [], script: [], frame: [] };

  // [module:storage] start
  // Browser šalje i čita fajlove direktno iz bucket-a.
  if (env.STORAGE_DRIVER === "s3" && env.S3_BUCKET) {
    const origin = s3BrowserOrigin({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    });
    sources.connect.push(origin);
    sources.img.push(origin);
  }
  // [module:storage] end

  // [module:monitoring] start
  const sentry = sentryOrigin(env.NEXT_PUBLIC_SENTRY_DSN);
  if (sentry) sources.connect.push(sentry);
  // [module:monitoring] end

  return sources;
}

export function middleware(req: NextRequest) {
  if (env.CSP_MODE === "off") return NextResponse.next();

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp({
    nonce,
    isDev: env.NODE_ENV === "development",
    sources: sourcesFromEnv(),
  });

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set(
    env.CSP_MODE === "report-only"
      ? "Content-Security-Policy-Report-Only"
      : "Content-Security-Policy",
    csp,
  );
  return res;
}

export const config = {
  matcher: [
    {
      // Samo HTML stranice: API rute, statika i slike ne trebaju CSP sa nonce-om.
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
