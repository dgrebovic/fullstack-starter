import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { auth } from ".";

/** Sesija za trenutni zahtev. Keširana: više poziva u istom renderu = jedan upit. */
export const getSession = cache(async () =>
  auth.api.getSession({ headers: await headers() }),
);

/**
 * Obavezna na početku SVAKE zaštićene stranice (i layout-a).
 * Layout i stranica se u App Routeru renderuju paralelno, pa provera samo u layout-u
 * ne sprečava da stranica pokrene upite pre preusmeravanja.
 */
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/");
  return session;
}
