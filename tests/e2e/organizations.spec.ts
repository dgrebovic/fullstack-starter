import { expect, linkFromEmail, signUpAndVerify, test } from "./fixtures";

test("organizacije: vlasnik poziva, gost prihvata, vlasnik vidi novog člana", async ({
  page,
  browser,
}) => {
  await signUpAndVerify(page, "Vlasnik");
  await page.getByRole("link", { name: "Organizacije" }).click();
  await page.getByLabel("Nova organizacija").fill("Moja firma");
  await page.getByRole("button", { name: "Napravi" }).click();
  await expect(
    page.getByRole("heading", { name: "Članovi: Moja firma" }),
  ).toBeVisible();

  const guestCtx = await browser.newContext();
  const guest = await guestCtx.newPage();
  const { email: guestEmail } = await signUpAndVerify(guest, "Gost");

  await page.getByLabel("Pozovi člana").fill(guestEmail);
  await page.getByRole("button", { name: "Pošalji poziv" }).click();
  await expect(page.getByRole("status")).toContainText(
    `Poziv je poslat na ${guestEmail}`,
  );

  await guest.goto(
    await linkFromEmail(
      guestEmail,
      "Poziv u Moja firma",
      "/accept-invitation/",
    ),
  );
  await expect(
    guest.getByRole("heading", { name: "Poziv u Moja firma" }),
  ).toBeVisible();
  await guest.getByRole("button", { name: "Prihvati poziv" }).click();
  await expect(guest).toHaveURL(/\/organizations/);

  await page.reload();
  await expect(
    page.getByRole("listitem").filter({ hasText: guestEmail }),
  ).toBeVisible();
  await guestCtx.close();
});
