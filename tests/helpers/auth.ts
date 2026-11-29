import { randomInt, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";

import { env } from "~/env";
import { getJobDriver } from "~/modules/jobs";
import {
  readOutbox,
  type StoredEmail,
} from "~/modules/email/providers/console";
import { appRouter } from "~/server/api/root";
import { createCallerFactory, createTRPCContext } from "~/server/api/trpc";
import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { user } from "~/server/db/auth-schema";
import { appUrl } from "~/server/features";
import { dataPath } from "~/server/paths";

/**
 * Sve ide kroz auth.handler sa pravim Request objektima: isti put kao iz browsera,
 * uključujući CSRF proveru origin-a, kolačiće i rate limit.
 */

/** Svaki "klijent" ima svoju IP adresu, kao u stvarnosti (rate limit je po IP-ju). */
export const randomIp = () =>
  `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

export async function authRequest(
  path: string,
  opts: { method?: string; body?: unknown; cookie?: string; ip?: string } = {},
) {
  const headers = new Headers({
    Origin: appUrl,
    [env.TRUSTED_IP_HEADER]: opts.ip ?? randomIp(),
  });
  if (opts.body !== undefined) headers.set("Content-Type", "application/json");
  if (opts.cookie) headers.set("Cookie", opts.cookie);
  return auth.handler(
    new Request(`${appUrl}/api/auth${path}`, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }),
  );
}

/** Spaja Set-Cookie odgovore u Cookie zaglavlje za sledeći zahtev. */
export function cookieFrom(res: Response, previous = ""): string {
  const jar = new Map(
    previous
      .split("; ")
      .filter(Boolean)
      .map((c) => c.split("=") as [string, string]),
  );
  for (const sc of res.headers.getSetCookie()) {
    const [pair] = sc.split(";");
    const idx = pair!.indexOf("=");
    const name = pair!.slice(0, idx);
    const value = pair!.slice(idx + 1);
    if (value === "" || /max-age=0/i.test(sc)) jar.delete(name);
    else jar.set(name, value);
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

export const uniqueEmail = (prefix = "user") =>
  `${prefix}-${randomUUID().slice(0, 8)}@example.com`;

export async function signUp(
  input: { email?: string; password?: string; name?: string } = {},
) {
  const email = input.email ?? uniqueEmail();
  const password = input.password ?? "lozinka-za-test";
  const res = await authRequest("/sign-up/email", {
    body: { email, password, name: input.name ?? "Test Korisnik" },
  });
  return { res, email, password };
}

export async function signIn(email: string, password: string, ip?: string) {
  const res = await authRequest("/sign-in/email", {
    body: { email, password },
    ip,
  });
  return { res, cookie: cookieFrom(res) };
}

/**
 * Korisnik spreman za testove koji nisu o samoj registraciji: potvrda emaila se
 * preskače direktnim upisom (tok verifikacije ima svoje testove u auth.test.ts).
 */
export async function createUser(
  input: { email?: string; name?: string } = {},
) {
  const { email, password, res } = await signUp(input);
  if (!res.ok)
    throw new Error(
      `Registracija nije uspela: ${res.status} ${await res.text()}`,
    );
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.email, email));
  const login = await signIn(email, password);
  if (!login.res.ok)
    throw new Error(`Prijava nije uspela: ${login.res.status}`);
  const row = await db.query.user.findFirst({ where: eq(user.email, email) });
  return {
    id: row!.id,
    email,
    password,
    name: row!.name,
    cookie: login.cookie,
  };
}

const createCaller = createCallerFactory(appRouter);

/** tRPC poziv sa pravom sesijom (isti createTRPCContext kao HTTP handler). */
export async function callerFor(cookie?: string, ip = randomIp()) {
  const headers = new Headers({ [env.TRUSTED_IP_HEADER]: ip });
  if (cookie) headers.set("Cookie", cookie);
  return createCaller(await createTRPCContext({ headers }));
}

/** Emailovi poslati na adresu (čeka da se završe poslovi u redu). */
export async function emailsTo(address: string): Promise<StoredEmail[]> {
  await getJobDriver().drain();
  const all = await readOutbox(dataPath(env.EMAIL_OUTBOX_DIR));
  return all.filter((m) => m.to === address);
}

export function linkIn(email: StoredEmail, contains: string): string {
  const url = [...email.text.matchAll(/https?:\/\/\S+/g)]
    .map((m) => m[0])
    .find((u) => u.includes(contains));
  if (!url)
    throw new Error(`Link sa "${contains}" nije u emailu "${email.subject}"`);
  return url;
}

/** Prati link iz emaila kroz auth handler (bez praćenja redirect-a). */
export async function followAuthLink(url: string, cookie?: string) {
  const u = new URL(url);
  return authRequest(u.pathname.replace(/^\/api\/auth/, "") + u.search, {
    cookie,
  });
}
