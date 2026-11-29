import { describe, expect, it } from "vitest";

import { env } from "~/env";
import { findConfigProblems } from "~/server/config-check";

const base = {
  ...env,
  NODE_ENV: "production" as const,
  EMAIL_PROVIDER: "console" as const,
  STRIPE_SECRET_KEY: "sk_live_x", // [module:billing]
};

describe("provera konfiguracije pri startu", () => {
  it("ispravna konfiguracija nema problema", () => {
    expect(findConfigProblems(base)).toEqual([]);
  });

  it("resend bez ključa i example.com pošiljalac u produkciji", () => {
    const p = findConfigProblems({
      ...base,
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: undefined,
    });
    expect(p).toEqual(
      expect.arrayContaining([
        expect.stringContaining("RESEND_API_KEY"),
        expect.stringContaining("EMAIL_FROM"),
      ]),
    );
  });

  // [module:storage] start
  it("s3 bez obaveznih podešavanja navodi svako posebno", () => {
    const p = findConfigProblems({
      ...base,
      STORAGE_DRIVER: "s3",
      S3_BUCKET: undefined,
      S3_ACCESS_KEY_ID: undefined,
      S3_SECRET_ACCESS_KEY: undefined,
    });
    expect(p.filter((x) => x.includes("STORAGE_DRIVER=s3"))).toHaveLength(3);
  });
  // [module:storage] end

  // [module:billing] start
  it("delimično podešen Stripe i test ključ u produkciji", () => {
    expect(
      findConfigProblems({
        ...base,
        STRIPE_WEBHOOK_SECRET: undefined,
        STRIPE_PRICE_ID: undefined,
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Billing: postavi sva tri"),
      ]),
    );
    expect(
      findConfigProblems({ ...base, STRIPE_SECRET_KEY: "sk_test_x" }),
    ).toEqual(
      expect.arrayContaining([expect.stringContaining("test Stripe ključ")]),
    );
  });
  // [module:billing] end

  // [module:billing] start
  it("Stripe potpuno isključen je ispravno stanje", () => {
    expect(
      findConfigProblems({
        ...base,
        STRIPE_SECRET_KEY: undefined,
        STRIPE_WEBHOOK_SECRET: undefined,
        STRIPE_PRICE_ID: undefined,
      }),
    ).toEqual([]);
  });
  // [module:billing] end

  it("GitHub: oba ili nijedan", () => {
    expect(
      findConfigProblems({
        ...base,
        BETTER_AUTH_GITHUB_CLIENT_ID: "x",
      }),
    ).toEqual(expect.arrayContaining([expect.stringContaining("GitHub")]));
  });
});
