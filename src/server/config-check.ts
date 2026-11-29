import { env } from "~/env";

/**
 * Provere koje zavise od više varijabli. Pokreće se pri startu servera (instrumentation.ts)
 * i workera, da pogrešna konfiguracija padne odmah, a ne pri prvom emailu ili uploadu.
 * Vraća listu problema umesto da baca, da bi se lako testirala.
 */
export function findConfigProblems(e: typeof env = env): string[] {
  const problems: string[] = [];
  const isProd = e.NODE_ENV === "production";

  // Email (infrastruktura)
  if (e.EMAIL_PROVIDER === "resend" && !e.RESEND_API_KEY) {
    problems.push("EMAIL_PROVIDER=resend zahteva RESEND_API_KEY");
  }
  if (
    isProd &&
    e.EMAIL_PROVIDER === "resend" &&
    e.EMAIL_FROM.includes("example.com")
  ) {
    problems.push("EMAIL_FROM mora biti tvoja adresa u produkciji");
  }

  // [module:storage] start
  if (e.STORAGE_DRIVER === "s3") {
    for (const key of [
      "S3_BUCKET",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
    ] as const) {
      if (!e[key]) problems.push(`STORAGE_DRIVER=s3 zahteva ${key}`);
    }
  }
  // [module:storage] end

  // [module:billing] start
  // Delimično podešen Stripe je skoro uvek greška.
  const stripe = [
    e.STRIPE_SECRET_KEY,
    e.STRIPE_WEBHOOK_SECRET,
    e.STRIPE_PRICE_ID,
  ].filter(Boolean).length;
  if (stripe > 0 && stripe < 3) {
    problems.push(
      "Billing: postavi sva tri STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_ID (ili nijedan)",
    );
  }
  if (isProd && e.STRIPE_SECRET_KEY?.startsWith("sk_test_")) {
    problems.push("Billing: test Stripe ključ u produkciji");
  }
  // [module:billing] end

  // GitHub OAuth: oba ili nijedan
  if (
    Boolean(e.BETTER_AUTH_GITHUB_CLIENT_ID) !==
    Boolean(e.BETTER_AUTH_GITHUB_CLIENT_SECRET)
  ) {
    problems.push(
      "GitHub login: postavi i BETTER_AUTH_GITHUB_CLIENT_ID i BETTER_AUTH_GITHUB_CLIENT_SECRET",
    );
  }

  return problems;
}

export function assertValidConfig() {
  const problems = findConfigProblems();
  if (problems.length > 0) {
    throw new Error(
      `Neispravna konfiguracija:\n${problems.map((p) => `  - ${p}`).join("\n")}`,
    );
  }
}
