/**
 * [module:monitoring] Šta Sentry SME da prikupi. Podrazumevano Sentry v11 šalje kolačiće,
 * zaglavlja, tela zahteva i query parametre; kod nas bi to bili session tokeni, lozinke
 * (telo prijave) i potpisani storage tokeni (?token=). Sve je isključeno osim
 * bezopasnih zaglavlja. Proširuj svesno; test u tests/unit/monitoring.test.ts čuva ovo.
 */
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: {
      allow: ["user-agent", "content-type", "accept-language", "referer"],
    },
    response: false,
  },
  httpBodies: [],
  urlQueryParams: false,
} as const;

/** Promenljiva kopija (Sentry tipovi ne prihvataju readonly nizove). */
export function sentryDataCollection() {
  return {
    ...SENTRY_DATA_COLLECTION,
    httpHeaders: {
      request: { allow: [...SENTRY_DATA_COLLECTION.httpHeaders.request.allow] },
      response: false,
    },
    httpBodies: [] as never[],
  };
}
