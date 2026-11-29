/**
 * Content-Security-Policy sa nonce-om po zahtevu. Čista funkcija: ulaz su izvori
 * koje aktivni moduli zahtevaju, izlaz je zaglavlje (testirano u tests/unit/csp.test.ts).
 *
 * Kad dodaješ spoljni servis (analitika, CDN, embed), dodaj njegov origin u
 * cspSourcesFromEnv(), ne direktno u politiku.
 */
export type CspSources = {
  connect: string[];
  img: string[];
  script: string[];
  frame: string[];
};

export function buildCsp(o: {
  nonce: string;
  isDev: boolean;
  sources: CspSources;
}) {
  const uniq = (xs: string[]) => [...new Set(xs)].join(" ");
  const directives: Record<string, string> = {
    "default-src": "'self'",
    // strict-dynamic: skripte koje učita skripta sa nonce-om su dozvoljene (Next chunk-ovi).
    "script-src": uniq([
      "'self'",
      `'nonce-${o.nonce}'`,
      "'strict-dynamic'",
      ...(o.isDev ? ["'unsafe-eval'"] : []), // React Fast Refresh u razvoju
      ...o.sources.script,
    ]),
    // React style atributi i next/font zahtevaju inline stilove; rizik je mnogo manji nego za skripte.
    "style-src": "'self' 'unsafe-inline'",
    "img-src": uniq(["'self'", "blob:", "data:", ...o.sources.img]),
    "font-src": "'self' data:",
    "connect-src": uniq([
      "'self'",
      ...(o.isDev ? ["ws:"] : []),
      ...o.sources.connect,
    ]),
    "frame-src": o.sources.frame.length ? uniq(o.sources.frame) : "'none'",
    "frame-ancestors": "'none'",
    "object-src": "'none'",
    "base-uri": "'self'",
    "form-action": "'self'",
    "worker-src": "'self' blob:",
    "manifest-src": "'self'",
  };
  const policy = Object.entries(directives).map(([k, v]) => `${k} ${v}`);
  if (!o.isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}
