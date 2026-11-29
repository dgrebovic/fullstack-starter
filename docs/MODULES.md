# Moduli

Svaki modul živi u `src/modules/<ime>/` i ima `module.json` sa opisom, zavisnostima, fajlovima van modula i env varijablama. Pregled:

```bash
npm run module -- list
```

| Modul | Vrsta | Zavisi od | Uključuje se |
|---|---|---|---|
| email | infrastruktura | — | uvek; `EMAIL_PROVIDER=console\|resend` |
| jobs | infrastruktura | email | uvek; `JOBS_DRIVER=inline\|pgboss` |
| storage | uklonjiv | — | uvek; `STORAGE_DRIVER=local\|s3` |
| realtime | uklonjiv | — | `REALTIME_ENABLED=true` |
| billing | uklonjiv | — | kad su postavljena sva tri `STRIPE_*` |
| organizations | uklonjiv | email, jobs | uvek |
| rate-limit | uklonjiv | — | `RATE_LIMIT_ENABLED=true` |
| monitoring | uklonjiv | — | kad je postavljen `SENTRY_DSN` |

**Infrastruktura** se ne uklanja, već menja: od nje zavisi sam auth (potvrda emaila, reset lozinke). Drugi email provajder je novi fajl u `src/modules/email/providers/` sa istim interfejsom.

## Uključivanje i isključivanje

Isključivanje kroz env ne briše kod ni tabele, samo gasi ponašanje. UI sakriva delove koji nisu aktivni (`src/server/features.ts` je jedino mesto koje to odlučuje). Neispravne kombinacije, kao `STORAGE_DRIVER=s3` bez ključeva, obaraju start sa jasnom porukom (`src/server/config-check.ts`).

## Uklanjanje

```bash
npm run module -- remove billing --dry-run   # pregled svake izmene, fajl i linija
npm run module -- remove billing
npm run db:generate                          # migracija koja briše tabele modula
npm run check
```

Skripta briše folder modula i fajlove iz `paths` u `module.json`, pa u ostatku koda uklanja markirane delove:

```ts
import { publish } from "~/modules/realtime"; // [module:realtime]     ← briše se linija

// [module:realtime] start                                             ← briše se blok
await publish(`user:${id}`, "post.created", { id });
// [module:realtime] end
```

U JSX-u: `{/* [module:x] start */}` … `{/* [module:x] end */}`. U `.env.example`: `# [module:x] start` … `# [module:x] end`. Skripta odbija da ukloni modul od koga drugi zavise (prvo ukloni zavisne).

**Provereno:** svaki uklonjiv modul je uklonjen pojedinačno u čistoj kopiji projekta (typecheck, lint i unit testovi prolaze). Uklonjeni su i svi odjednom: minimalno jezgro prolazi typecheck, lint, unit i integracione testove, produkcijski build i e2e u browseru. Generisana migracija briše tačno 9 tabela modula i kolonu `active_organization_id`.

**Pravilo za nov kod:** svaka linija van modula koja ga koristi dobija marker. `npm run module:verify` (pokreće se i u CI-ju) uklanja svaki modul u privremenoj kopiji i pada sa tačnim fajlom i linijom ako je neki marker zaboravljen.

Paketi koje posle uklanjanja možeš obrisati sa `npm uninstall`:

| Modul | Paketi |
|---|---|
| billing | `stripe` |
| storage | `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` |
| monitoring | `@sentry/nextjs` |
| realtime, organizations, rate-limit | nema sopstvenih paketa |

## Dodavanje novog modula

1. `src/modules/<ime>/`: `schema.ts` (ako ima tabele), `index.ts` (javni API), `router.ts` (tRPC), `components/` (UI), `module.json`.
2. Šemu re-eksportuj u `src/server/db/schema.ts`, a router registruj u `src/server/api/root.ts`. Obe linije dobijaju marker.
3. Env varijable idu u `src/env.js` unutar `// [module:<ime>] start/end` bloka. Proveru kombinacija dodaj u `config-check.ts`.
4. Stranice u `src/app/...` i testove navedi u `paths`.
5. `npm run module -- remove <ime> --dry-run` mora da prikaže sve tačke dodira.

ESLint čuva granice: serverski kod ne zavisi od `src/app`, a klijentski kod sme iz modula da uveze samo `client`, `components/*` i `events`.

---

## email

Javni API: `sendEmail`, `sendTemplate`, `renderTemplate`. Auth emailove šalji kroz `enqueueEmail` (jobs), ne direktno, da dobiju retry i da vreme odgovora ne otkriva postojanje naloga.

- **Razvoj:** `EMAIL_PROVIDER=console` upisuje poruke u `.data/outbox`, a pregled je na `/dev/mail`.
- **Produkcija:** `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` i `EMAIL_FROM` sa verifikovanog domena.
- **Novi šablon:** funkcija u `templates.ts` koja vraća temu, HTML i tekst. Korisnički unos se escapuje (pokriveno testom).

## jobs

Novi posao je nova stavka u `src/modules/jobs/registry.ts`, sa Zod šemom payload-a. Ime posla se čuva u bazi, pa postojeći ne preimenuj.

- **`inline`:** posao se izvršava u web procesu, bez trajnosti između restartova. Za razvoj, testove i serverless.
- **`pgboss`:** trajni red u Postgres-u (šema `pgboss`), plus worker: `npm run worker` u razvoju, a u produkciji Docker target `worker`. Proverena svojstva: poslovi čekaju dok worker ne radi, retry sa eksponencijalnim čekanjem, cron (`maintenance.cleanup` svakog dana u 03:15 UTC) i uredno gašenje na SIGTERM.

## storage

Tok uploada: `file.createUpload` daje potpisan URL, browser šalje PUT direktno u storage, a `file.confirmUpload` proverava da li objekat postoji i ima deklarisanu veličinu. Nepotvrđeni uploadi se brišu posle 24 h.

- **`local`:** fajlovi u `.data/uploads`, a upload i download idu kroz naše rute sa HMAC tokenom. Pogodno za jedan server sa trajnim diskom. Docker volume mora biti deljen između web i worker procesa.
- **`s3`:** AWS S3, Cloudflare R2, MinIO ili Backblaze. CSP automatski dozvoljava origin bucket-a.

Bucket mora imati CORS pravilo:

```json
[{ "AllowedOrigins": ["https://tvoj-domen.com"], "AllowedMethods": ["PUT", "GET"],
   "AllowedHeaders": ["content-type", "content-length"], "MaxAgeSeconds": 3600 }]
```

Lokalni S3 za probu: `docker compose --profile s3 up -d`, zatim `S3_ENDPOINT=http://localhost:9000`, `S3_FORCE_PATH_STYLE=true`, `S3_ACCESS_KEY_ID=minio`, `S3_SECRET_ACCESS_KEY=minio-secret` i bucket napravljen u MinIO konzoli (port 9001).

## realtime

`publish(topic, event, data)` na serveru i `<RealtimeRefresh events={[...]} />` na stranici. Događaji nose samo ID-jeve: klijent posle događaja ponovo učitava podatke kroz tRPC, gde važe pravila pristupa. Teme su `user:<id>` i `org:<id>` (samo uz aktivnu organizaciju). Novi događaj se dodaje u `events.ts`.

Svaka instanca drži jednu dodatnu Postgres konekciju za LISTEN, pa radi i sa više instanci. **Ograničenje:** serverless platforme prekidaju duge SSE konekcije (Vercel posle ograničenog vremena). EventSource se sam ponovo povezuje, ali za intenzivan realtime na serverless-u koristi Pusher ili Ably.

## billing

Pretplatnik je **korisnik**. Stanje pretplate u bazi menjaju isključivo webhook-ovi.

- **Podešavanje:** Stripe proizvod sa cenom (`STRIPE_PRICE_ID`) i webhook na `https://tvoj-domen/api/webhooks/stripe`. Događaji: `checkout.session.completed` i `customer.subscription.*`.
- **Lokalno:** `stripe listen --forward-to localhost:3000/api/webhooks/stripe` daje `STRIPE_WEBHOOK_SECRET`.
- **Plaćene funkcije:** `protectedProcedure.use(requirePlan("pro"))`. Bez uključenog billing-a svi korisnici prolaze.
- **`past_due` zadržava pristup** dok Stripe ponavlja naplatu; `unpaid` i `canceled` ga ukidaju.
- **Naplata po organizaciji:** zameni `userId` sa `organizationId` u `billing/schema.ts` i `service.ts`, i dodaj `organizations` u `dependsOn`.
- Verzija Stripe API-ja je zakucana u `stripe.ts`. Menjaj je zajedno sa testovima.

## organizations

Kreiranje, pozivi i promena aktivne organizacije idu kroz `authClient.organization.*`. Podaci organizacije idu kroz tRPC sa `orgProcedure`, koji članstvo proverava u bazi pri svakom pozivu, pa uklonjen član odmah gubi pristup. Za ograničenje po ulozi: `orgProcedure.use(requireOrgRole("owner", "admin"))`.

## rate-limit

Pokriva dve stvari:
1. **Auth endpointe (Better Auth):** prijava 10/min, registracija 5/min, reset lozinke 3/min, po IP-ju.
2. **tRPC procedure:** `protectedProcedure.use(rateLimit({ name, limit, windowSec }))`, po korisniku, a bez sesije po IP-ju.

`database` drajver je atomski i ispravan sa više instanci (proveren testom sa 50 paralelnih zahteva). `TRUSTED_IP_HEADER` mora biti zaglavlje koje postavlja **tvoj** proxy; bez proxy-ja klijent ga može lažirati.

## monitoring

Sentry se uključuje kad je `SENTRY_DSN` (server) ili `NEXT_PUBLIC_SENTRY_DSN` (browser) postavljen. Bez DSN-a Sentry kod se ne učitava. Svaki `logger.error` stiže u Sentry.

Politika privatnosti (`privacy.ts`) **ne šalje** kolačiće, tela zahteva, query parametre ni korisničke podatke. Sentry v11 ih podrazumevano šalje, a kod nas bi to bili session tokeni, lozinke i potpisani storage tokeni. Za čitljive stack trace-ove postavi `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` i `SENTRY_PROJECT` pri build-u.
