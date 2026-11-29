# Fullstack starter

Next.js 15 · TypeScript · tRPC · Drizzle + PostgreSQL · Better Auth · Tailwind v4 + shadcn/ui

Polazna tačka za web aplikacije sa svim što produkcija traži: auth sa potvrdom emaila i resetom lozinke, organizacije i uloge, upload fajlova, pozadinski poslovi i cron, realtime, Stripe pretplate, rate limit, praćenje grešaka, CSP i Docker. Sve osim jezgra su **moduli** koje uključuješ preko env-a ili uklanjaš jednom komandom.

- [docs/MODULES.md](./docs/MODULES.md): svaki modul, podešavanje za produkciju i uklanjanje
- [DECISIONS.md](./DECISIONS.md): tehničke odluke, obrazloženja i rizici

## Pokretanje

Potrebno: Node 22+ i Docker.

```bash
npm install
cp .env.example .env          # zatim postavi BETTER_AUTH_SECRET: openssl rand -base64 32
npm run db:up                 # Postgres u Dockeru
npm run db:migrate
npm run dev                   # http://localhost:3000
```

Registruj se, pa link za potvrdu otvori na **http://localhost:3000/dev/mail** (u razvoju se emailovi ne šalju, već čuvaju lokalno).

## Komande

| Komanda | Šta radi |
|---|---|
| `npm run dev` | Razvojni server |
| `npm run check` | Lint, tipovi i svi testovi (isto što i CI) |
| `npm run test:unit` | Unit testovi, bez baze (~5 s) |
| `npm run test:integration` | Integracioni testovi na pravoj bazi `app_test` (pravi se sama) |
| `npm run test:coverage` | Svi testovi + pokrivenost sa pragovima |
| `npm run test:e2e` | Playwright protiv produkcijskog build-a (prvo `npm run build`) |
| `npm run db:generate` / `db:migrate` | Nova migracija iz `schema.ts` / primena migracija |
| `npm run worker` | Worker za pozadinske poslove (samo uz `JOBS_DRIVER=pgboss`) |
| `npm run module -- list` | Pregled modula |
| `npm run module -- remove <ime> [--dry-run]` | Uklanjanje modula |
| `npm run module:verify` | Provera da se svaki modul čisto uklanja (i u CI-ju) |
| `npm run preview` | Produkcijski build + pokretanje lokalno |

## Struktura

```
src/
  app/                    stranice i API rute (tanki slojevi)
    (app)/                zaštićena zona: svaka stranica počinje sa requireSession()
  modules/<ime>/          moduli: schema, router, servis, components/, module.json
  server/
    api/                  tRPC: publicProcedure, protectedProcedure, routeri jezgra
    better-auth/          auth konfiguracija, requireSession()
    db/                   šema jezgra + re-eksport šema modula
    features.ts           šta je uključeno (jedino mesto koje to odlučuje)
    config-check.ts       provera kombinacija env-a pri startu (fail-fast)
    security/csp.ts       CSP sa nonce-om
  env.js                  sve env varijable, validirane
  worker.ts               worker proces
tests/
  unit/  integration/  e2e/  helpers/
drizzle/                  SQL migracije (commit-uju se)
docs/MODULES.md
```

## Nova funkcionalnost (obrazac)

1. Tabela u `src/server/db/schema.ts` (ili u `schema.ts` novog modula), pa `npm run db:generate` i `npm run db:migrate`.
2. Router: ulaz validiran Zod-om, upiti ograničeni na `ctx.session.user.id`. Registruj ga u `src/server/api/root.ts`.
3. Stranica u `src/app/(app)/...`, koja počinje sa `await requireSession()`.
4. Integracioni test: pravo ponašanje, izolacija između korisnika, validacija.

Pravila:
- Podacima se pristupa samo kroz tRPC procedure.
- Nova env varijabla ide u `src/env.js` i `.env.example`.
- Forme koriste `action`, ne `onSubmit`: React tako ponavlja slanje poslato pre hidracije.

## Testovi

Testovi idu kroz prave puteve, ne kroz mock-ove: korisnici se prave preko istog HTTP endpointa kao iz browsera (sa CSRF proverom i kolačićima), baza je pravi Postgres sa pravim migracijama, pg-boss red i LISTEN/NOTIFY su pravi. Spolja su zamenjeni samo Stripe API i Resend.

E2E u okruženju bez Playwright CDN-a: `CHROMIUM_PATH=/putanja/do/chromium npm run test:e2e`.

## Deploy

**Docker (VPS, Fly, Railway, Render, ECS…):**

```bash
docker build --target web -t app-web .
docker build --target worker -t app-worker .     # samo uz JOBS_DRIVER=pgboss
docker run --rm --env-file .env.prod app-web node scripts/migrate.mjs   # pre svakog deploy-a
```

Ceo sistem lokalno: `docker compose --profile prod up --build`.

**Vercel** radi uz `JOBS_DRIVER=inline` i `STORAGE_DRIVER=s3` (nema trajnog diska ni dugih procesa). Migracije pokreći kao zaseban korak u CI-ju.

Obavezno u produkciji: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (https) i `EMAIL_PROVIDER`. Pogrešna kombinacija obara start sa listom problema.
