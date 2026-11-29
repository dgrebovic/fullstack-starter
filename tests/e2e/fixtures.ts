import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";

const OUTBOX = path.resolve(process.env.EMAIL_OUTBOX_DIR ?? ".data/outbox");

type Mail = { to: string; subject: string; text: string };

/** Čeka email (poslat kroz red poslova) i vraća prvi link koji sadrži `contains`. */
export async function linkFromEmail(
  to: string,
  subject: string,
  contains: string,
) {
  for (let i = 0; i < 50; i++) {
    const files = await readdir(OUTBOX).catch(() => []);
    for (const f of files) {
      const m = JSON.parse(
        await readFile(path.join(OUTBOX, f), "utf8"),
      ) as Mail;
      if (m.to === to && m.subject === subject) {
        const url = m.text
          .match(/https?:\/\/\S+/g)
          ?.find((u) => u.includes(contains));
        if (url) return url;
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Email "${subject}" za ${to} nije stigao`);
}

export const uniqueEmail = (p = "e2e") =>
  `${p}-${randomUUID().slice(0, 8)}@example.com`;

/** Registracija kroz UI + klik na link iz emaila. Završava prijavljen na /dashboard. */
export async function signUpAndVerify(page: Page, name = "E2E Korisnik") {
  const email = uniqueEmail();
  await page.goto("/");
  await page.getByRole("button", { name: "Napravi nalog" }).click();
  await page.getByLabel("Ime").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Lozinka").fill("lozinka-za-e2e");
  await page.getByRole("button", { name: "Napravi nalog" }).click();
  await expect(page.getByRole("status")).toContainText("Poslali smo link");

  await page.goto(
    await linkFromEmail(email, "Potvrdi email adresu", "verify-email"),
  );
  await expect(page).toHaveURL(/\/dashboard/);
  return { email, password: "lozinka-za-e2e" };
}

/**
 * Svaki test kao drugi klijent (sopstvena IP adresa za rate limit) i sa proverom
 * da CSP nije ništa blokirao: pokvaren CSP tiho lomi stranicu.
 */
export const test = base.extend<{ cspViolations: string[] }>({
  context: async ({ context }, use) => {
    await context.setExtraHTTPHeaders({
      "x-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`,
    });
    await use(context);
  },
  cspViolations: [
    async ({ page }, use) => {
      const violations: string[] = [];
      page.on("console", (msg) => {
        const t = msg.text();
        if (
          /Content Security Policy|Refused to (load|execute|connect)/i.test(t)
        )
          violations.push(t);
      });
      await use(violations);
      expect(violations, "CSP je blokirao resurse").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
