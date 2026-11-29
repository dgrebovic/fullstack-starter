import {
  expect,
  linkFromEmail,
  signUpAndVerify,
  test,
  uniqueEmail,
} from "./fixtures";

test("registracija → potvrda emaila → dashboard → odjava", async ({ page }) => {
  await signUpAndVerify(page, "Ana");
  await expect(page.getByText("Prijavljen si kao")).toContainText("Ana");
  await page.getByRole("button", { name: "Odjavi se" }).click();
  await expect(page.getByRole("heading", { name: "Prijava" })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/$/);
});

test("prijava pre potvrde emaila prikazuje jasnu poruku", async ({ page }) => {
  const email = uniqueEmail();
  await page.goto("/");
  await page.getByRole("button", { name: "Napravi nalog" }).click();
  await page.getByLabel("Ime").fill("Nepotvrđen");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Lozinka").fill("lozinka-za-e2e");
  await page.getByRole("button", { name: "Napravi nalog" }).click();
  await expect(page.getByRole("status")).toBeVisible();

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Lozinka").fill("lozinka-za-e2e");
  await page.getByRole("button", { name: "Prijavi se" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Email još nije potvrđen",
  );
});

test("pogrešna lozinka", async ({ page }) => {
  const { email } = await signUpAndVerify(page);
  await page.getByRole("button", { name: "Odjavi se" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Lozinka").fill("pogresna-lozinka");
  await page.getByRole("button", { name: "Prijavi se" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Pogrešan email ili lozinka.",
  );
});

test("zaboravljena lozinka: email → nova lozinka → prijava", async ({
  page,
}) => {
  const { email } = await signUpAndVerify(page);
  await page.getByRole("button", { name: "Odjavi se" }).click();

  await page.getByRole("link", { name: "Zaboravljena lozinka?" }).click();
  // Klijentska navigacija: sačekaj novu stranicu, inače se popuni polje sa prethodne.
  await expect(
    page.getByRole("heading", { name: "Zaboravljena lozinka" }),
  ).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Pošalji link" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Ako nalog sa tom adresom postoji",
  );

  await page.goto(
    await linkFromEmail(email, "Promena lozinke", "reset-password"),
  );
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  await page.getByLabel("Nova lozinka").fill("potpuno-nova-123");
  await page.getByLabel("Ponovi lozinku").fill("potpuno-nova-123");
  await page.getByRole("button", { name: "Sačuvaj lozinku" }).click();
  await expect(page.getByRole("status")).toContainText("Lozinka je promenjena");

  await page.getByRole("link", { name: "Prijavi se" }).click();
  await expect(page.getByRole("heading", { name: "Prijava" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Lozinka").fill("potpuno-nova-123");
  await page.getByRole("button", { name: "Prijavi se" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
});

test("zaštićena stranica vraća na prijavu, pa nazad posle prijave", async ({
  page,
}) => {
  const { email, password } = await signUpAndVerify(page);
  await page.getByRole("button", { name: "Odjavi se" }).click();
  // Ruta jezgra (ne modula), da test važi i kad su moduli uklonjeni.
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/");
  await page.goto("/?next=%2Fdashboard%3Fizvor%3Dlink");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Lozinka").fill(password);
  await page.getByRole("button", { name: "Prijavi se" }).click();
  await expect(page).toHaveURL(/\/dashboard\?izvor=link$/);
});

test("open redirect kroz ?next= je blokiran", async ({ page }) => {
  const { email, password } = await signUpAndVerify(page);
  await page.getByRole("button", { name: "Odjavi se" }).click();
  await page.goto("/?next=//evil.example");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Lozinka").fill(password);
  await page.getByRole("button", { name: "Prijavi se" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/dashboard$/);
});
