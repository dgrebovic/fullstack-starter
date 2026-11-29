import { expect, signUpAndVerify, test } from "./fixtures";

test("fajlovi: upload, preuzimanje, brisanje", async ({ page }) => {
  await signUpAndVerify(page);
  await page.getByRole("link", { name: "Fajlovi" }).click();
  await expect(page.getByLabel("Izaberi fajl")).toBeEnabled(); // hidrirano
  await page.getByLabel("Izaberi fajl").setInputFiles({
    name: "izveštaj.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("sadržaj izveštaja"),
  });
  await expect(page.getByRole("status")).toHaveText(
    "Otpremljeno: izveštaj.txt",
  );
  const item = page.getByRole("listitem").filter({ hasText: "izveštaj.txt" });
  await expect(item).toBeVisible();

  // Osluškivanje na nivou konteksta, registrovano PRE klika: odgovor u novom tabu
  // može stići pre nego što bi se slušalac na tabu stigao registrovati.
  const download = page
    .context()
    .waitForEvent("response", (r) => r.url().includes("/api/storage/download"));
  await item.getByRole("button", { name: "Preuzmi" }).click();
  const res = await download;
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toMatch(/^attachment;/);
  // Telo "attachment" odgovora browser ne čuva (preuzimanje), pa sadržaj proveravamo
  // ponovnim zahtevom na isti potpisan URL.
  expect(await (await page.request.get(res.url())).text()).toBe(
    "sadržaj izveštaja",
  );

  await item.getByRole("button", { name: /Obriši/ }).click();
  await expect(item).toHaveCount(0);
});

test("fajlovi: nedozvoljen tip je odbijen pre slanja", async ({ page }) => {
  await signUpAndVerify(page);
  await page.goto("/files");
  await expect(page.getByLabel("Izaberi fajl")).toBeEnabled(); // hidrirano
  await page.getByLabel("Izaberi fajl").setInputFiles({
    name: "skripta.html",
    mimeType: "text/html",
    buffer: Buffer.from("<script>alert(1)</script>"),
  });
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "nije dozvoljen",
  );
});
