import path from "node:path";

/**
 * Putanja do podataka (outbox, lokalni uploadi). Relativne putanje se razrešavaju
 * u odnosu na koren projekta, NE na trenutni direktorijum: standalone Next server
 * radi chdir u .next/standalone, pa bi podaci inače završili u build izlazu
 * i nestali pri sledećem build-u. APP_ROOT postavlja scripts/start.mjs.
 */
export function dataPath(p: string) {
  if (path.isAbsolute(p)) return p;
  return path.resolve(process.env.APP_ROOT ?? process.cwd(), p);
}
