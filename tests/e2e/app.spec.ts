import AxeBuilder from "@axe-core/playwright";

import { expect, signUpAndVerify, test } from "./fixtures";

test("beleške: dodavanje i brisanje", async ({ page }) => {
  await signUpAndVerify(page);
  await page.getByLabel("Nova beleška").fill("Kupiti mleko");
  await page.getByRole("button", { name: "Sačuvaj" }).click();
  const item = page.getByRole("listitem").filter({ hasText: "Kupiti mleko" });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: /Obriši/ }).click();
  await expect(item).toHaveCount(0);
  await expect(page.getByText("Još nema beležaka")).toBeVisible();
});

test("bezbednosna zaglavlja i CSP sa nonce-om na svakoj stranici", async ({
  page,
}) => {
  const res = await page.goto("/");
  const h = res!.headers();
  expect(h["content-security-policy"]).toMatch(
    /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/,
  );
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();

  const res2 = await page.goto("/");
  expect(res2!.headers()["content-security-policy"]).not.toBe(
    h["content-security-policy"],
  );
});

test("nepostojeća stranica i razvojno sanduče u produkciji vraćaju 404", async ({
  page,
}) => {
  expect((await page.goto("/nepostoji"))!.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Ova stranica ne postoji" }),
  ).toBeVisible();
  expect((await page.goto("/dev/mail"))!.status()).toBe(404);
});

test("pristupačnost (axe): bez ozbiljnih problema na glavnim stranicama", async ({
  page,
}) => {
  const check = async (label: string) => {
    const r = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const serious = r.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(serious.map((v) => `${label}: ${v.id} (${v.nodes.length})`)).toEqual(
      [],
    );
  };
  await page.goto("/");
  await check("prijava");
  await page.goto("/forgot-password");
  await check("zaboravljena lozinka");
  await signUpAndVerify(page);
  await check("beleške");
  await page.goto("/files"); // [module:storage]
  await check("fajlovi"); // [module:storage]
  await page.goto("/organizations"); // [module:organizations]
  await check("organizacije"); // [module:organizations]
});
