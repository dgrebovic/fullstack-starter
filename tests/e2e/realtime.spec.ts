import { expect, signUpAndVerify, test } from "./fixtures";

test("realtime: beleška iz drugog taba se pojavljuje bez osvežavanja", async ({
  page,
  context,
}) => {
  await signUpAndVerify(page);
  const other = await context.newPage();
  await other.goto("/dashboard");
  await expect(other.getByTestId("realtime-status")).toHaveText("Uživo");
  await expect(page.getByTestId("realtime-status")).toHaveText("Uživo");

  await page.getByLabel("Nova beleška").fill("Iz prvog taba");
  await page.getByRole("button", { name: "Sačuvaj" }).click();
  await expect(
    other.getByRole("listitem").filter({ hasText: "Iz prvog taba" }),
  ).toBeVisible();
});
