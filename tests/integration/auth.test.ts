import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "~/server/db";
import { session, user } from "~/server/db/auth-schema";
import {
  authRequest,
  callerFor,
  cookieFrom,
  createUser,
  emailsTo,
  followAuthLink,
  linkIn,
  randomIp,
  signIn,
  signUp,
  uniqueEmail,
} from "../helpers/auth";

const errorCode = async (res: Response) =>
  ((await res.json()) as { code?: string }).code;

describe("registracija i potvrda emaila", () => {
  it("registracija šalje link za potvrdu i ne pravi sesiju", async () => {
    const { res, email } = await signUp({ name: "Ana" });
    expect(res.status).toBe(200);
    expect(cookieFrom(res)).not.toMatch(/session_token=/);

    const mails = await emailsTo(email);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe("Potvrdi email adresu");
    expect(mails[0]!.text).toContain("Ana");
    expect(linkIn(mails[0]!, "/api/auth/verify-email?token=")).toBeTruthy();
  });

  it("prijava pre potvrde je odbijena i šalje novi link", async () => {
    const { email, password } = await signUp();
    const { res } = await signIn(email, password);
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("EMAIL_NOT_VERIFIED");
    expect(await emailsTo(email)).toHaveLength(2);
  });

  it("link za potvrdu aktivira nalog, prijavljuje korisnika i šalje dobrodošlicu", async () => {
    const { email, password } = await signUp();
    const [verifyMail] = await emailsTo(email);

    const res = await followAuthLink(linkIn(verifyMail!, "verify-email"));
    expect(res.status).toBeLessThan(400);
    const cookie = cookieFrom(res);
    expect(cookie).toMatch(/session_token=/);

    const row = await db.query.user.findFirst({ where: eq(user.email, email) });
    expect(row!.emailVerified).toBe(true);
    const api = await callerFor(cookie);
    await expect(api.post.listMine()).resolves.toEqual([]);

    const subjects = (await emailsTo(email)).map((m) => m.subject);
    expect(subjects).toContain("Dobro došao");
    expect((await signIn(email, password)).res.status).toBe(200);
  });

  it("izmenjen ili izmišljen token ne potvrđuje nalog", async () => {
    const { email } = await signUp();
    const [mail] = await emailsTo(email);
    const tampered = linkIn(mail!, "verify-email").replace(
      /token=([^&]+)/,
      "token=$1x",
    );
    const res = await followAuthLink(tampered);
    expect(cookieFrom(res)).not.toMatch(/session_token=/);
    const row = await db.query.user.findFirst({ where: eq(user.email, email) });
    expect(row!.emailVerified).toBe(false);
  });

  it("postojeća adresa: isti odgovor kao uspeh (ne otkriva naloge), bez duplikata, vlasnik dobija obaveštenje", async () => {
    const email = uniqueEmail();
    const first = await signUp({ email, name: "Prvi" });
    const dup = await signUp({ email, name: "Napadač" });
    const dupUpper = await signUp({ email: email.toUpperCase() });

    expect(first.res.status).toBe(200);
    expect(dup.res.status).toBe(200);
    expect(dupUpper.res.status).toBe(200);
    expect(Object.keys((await dup.res.json()) as object).sort()).toEqual(
      Object.keys((await first.res.json()) as object).sort(),
    );

    expect(await db.$count(user)).toBe(1);
    const row = await db.query.user.findFirst({ where: eq(user.email, email) });
    expect(row!.name).toBe("Prvi"); // pokušaj nije prepisao podatke

    const subjects = (await emailsTo(email)).map((m) => m.subject);
    expect(subjects.filter((s) => s === "Već imaš nalog")).toHaveLength(2);
  });

  it("odbija prekratku lozinku i neispravan email", async () => {
    expect((await signUp({ password: "kratka" })).res.status).toBe(400);
    expect((await signUp({ email: "nije-email" })).res.status).toBe(400);
    expect(await db.$count(user)).toBe(0);
  });
});

describe("prijava i odjava", () => {
  it("pogrešna lozinka i nepostojeći nalog daju istu grešku", async () => {
    const u = await createUser();
    const wrong = await signIn(u.email, "pogresna-lozinka");
    const missing = await signIn(uniqueEmail(), "pogresna-lozinka");
    expect(wrong.res.status).toBe(401);
    expect(missing.res.status).toBe(401);
    expect(await errorCode(wrong.res)).toBe(await errorCode(missing.res));
  });

  it("odjava poništava sesiju na serveru, ne samo kolačić", async () => {
    const u = await createUser();
    const res = await authRequest("/sign-out", { body: {}, cookie: u.cookie });
    expect(res.status).toBe(200);
    // Stari kolačić više ne važi, čak i ako ga neko sačuva.
    await expect(
      (await callerFor(u.cookie)).post.listMine(),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("zahtev sa tuđeg origin-a je odbijen (CSRF)", async () => {
    const u = await createUser();
    const { auth } = await import("~/server/better-auth");
    const res = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example",
        },
        body: JSON.stringify({ email: u.email, password: u.password }),
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe("zaboravljena lozinka", () => {
  it("ceo tok: zahtev → email → nova lozinka → stara ne radi, sve sesije odjavljene", async () => {
    const u = await createUser();
    const otherDevice = await signIn(u.email, u.password);

    const req = await authRequest("/request-password-reset", {
      body: { email: u.email, redirectTo: "/reset-password" },
    });
    expect(req.status).toBe(200);

    const resetMail = (await emailsTo(u.email)).find(
      (m) => m.subject === "Promena lozinke",
    );
    expect(resetMail).toBeDefined();

    // Link iz emaila preusmerava na našu stranicu sa tokenom.
    const redirect = await followAuthLink(linkIn(resetMail!, "reset-password"));
    expect(redirect.status).toBe(302);
    const location = new URL(
      redirect.headers.get("location")!,
      "http://localhost:3000",
    );
    expect(location.pathname).toBe("/reset-password");
    const token = location.searchParams.get("token")!;
    expect(token).toBeTruthy();

    const reset = await authRequest("/reset-password", {
      body: { newPassword: "nova-lozinka-123", token },
    });
    expect(reset.status).toBe(200);

    expect((await signIn(u.email, u.password)).res.status).toBe(401);
    expect((await signIn(u.email, "nova-lozinka-123")).res.status).toBe(200);
    await expect(
      (await callerFor(otherDevice.cookie)).post.listMine(),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });

    // Token je jednokratan.
    const again = await authRequest("/reset-password", {
      body: { newPassword: "treca-lozinka-123", token },
    });
    expect(again.status).toBe(400);
  });

  it("za nepostojeći nalog vraća isti odgovor i ne šalje email", async () => {
    const email = uniqueEmail();
    const res = await authRequest("/request-password-reset", {
      body: { email, redirectTo: "/reset-password" },
    });
    expect(res.status).toBe(200);
    expect(await emailsTo(email)).toHaveLength(0);
  });
});

// [module:rate-limit] start
describe("rate limit na auth endpointima", () => {
  it("posle 10 neuspešnih prijava sa iste IP adrese vraća 429", async () => {
    const u = await createUser();
    const ip = randomIp();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++)
      statuses.push((await signIn(u.email, "pogresna", ip)).res.status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);

    // Druga IP adresa nije pogođena: limit ne blokira pravog korisnika na drugoj mreži.
    expect((await signIn(u.email, u.password)).res.status).toBe(200);
  });
});
// [module:rate-limit] end

describe("održavanje sesija", () => {
  it("istekla sesija ne daje pristup", async () => {
    const u = await createUser();
    await db
      .update(session)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(session.userId, u.id));
    await expect(
      (await callerFor(u.cookie)).post.listMine(),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
