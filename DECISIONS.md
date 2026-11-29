# Tehničke odluke

Predlog koji tim može da promeni ako se pojavi zahtev ili ograničenje koje to opravdava. Pouzdanost: **Visoka** = podržano kodom i testovima, **Srednja** = zavisi od pretpostavke.

## 1. Odluke

1. Jedan Next.js projekat, bez podele na frontend i backend repozitorijume
2. Moduli sa manifestom i markerima, uklonjivi jednom komandom
3. Postgres kao jedina infrastruktura (red poslova, realtime, rate limit)
4. Better Auth za autentifikaciju, organizacije i auth rate limit
5. Upload direktno u storage preko potpisanih URL-ova
6. Stripe kao izvor istine, webhook-ovi kao jedini pisac stanja pretplate
7. Zaštita podataka u tRPC procedurama, ne u layout-u ni middleware-u
8. Testovi kroz prave puteve, ne kroz mock-ove
9. CSP sa nonce-om, izveden iz aktivnih modula
10. Fail-fast pri neispravnoj konfiguraciji

## 2. Obrazloženje

### 2.1 Jedan projekat, bez monorepo podele (Srednja)

**Dokazi:** tRPC tipovi idu od baze do UI-ja bez generisanja koda. Server komponente proveravaju sesiju i rade prefetch (`src/app/(app)/dashboard/page.tsx`), a Better Auth kolačići su same-origin.

**Zašto ne podela:** odvojeni FE i BE doneli bi cross-origin kolačiće (`SameSite=None`, CORS), objavljivanje tipova kao paketa, dva deploya i gubitak server komponenti. Jedina korist, nezavisno skaliranje, već postoji tamo gde je bitna: worker je zaseban proces (`src/worker.ts`, Docker target `worker`).

**Kada promeniti:** kad drugi klijent (mobilna aplikacija, javni API) troši isti backend. Tada se prelazi na workspaces: `apps/web`, `apps/worker`, `apps/mobile`, `packages/api` (routeri), `packages/db`, `packages/auth`. ESLint pravila već čuvaju granice: serverski kod ne zavisi od `src/app`, a klijentski kod iz modula uvozi samo `client`, `components/*` i `events`. Zato je izdvajanje premeštanje fajlova, ne prepisivanje.

### 2.2 Moduli (Visoka)

**Dokazi:** svaki od 6 uklonjivih modula uklonjen je pojedinačno u čistoj kopiji, i typecheck, lint i unit testovi prolaze. Uklonjeni su i svi odjednom: minimalno jezgro prolazi typecheck, lint, 59 testova, produkcijski build i 10/10 e2e. Generisana migracija briše tačno 9 tabela modula i kolonu `active_organization_id`.

**Zašto markeri, a ne plugin sistem:** plugin registar (dinamičko učitavanje modula) bi dodao apstrakciju i izgubio statičke tipove tRPC routera. Markeri su običan kod koji TypeScript proverava, a skripta ih uklanja mehanički.

**Infrastruktura (email, jobs) se ne uklanja,** jer od nje zavisi auth. Menja se drajver ili provajder.

### 2.3 Postgres kao jedina infrastruktura (Visoka)

| Potreba | Izbor | Alternativa | Zašto ne alternativa |
|---|---|---|---|
| Red poslova, cron | pg-boss | BullMQ + Redis, Inngest | Nova infrastruktura ili spoljni nalog |
| Realtime | SSE + LISTEN/NOTIFY | Pusher, Ably, WebSocket servis | Nalog i trošak, ili poseban servis |
| Rate limit | atomski upsert u Postgres-u | Redis | Nova infrastruktura |

**Dokazi:** od 50 paralelnih zahteva rate limit propušta tačno limit. Email posao čeka u redu dok je worker ugašen i šalje se kad se worker pokrene. SSE korisnik dobija svoje događaje, a tuđe ne.

**Kada promeniti:** pri visokom opterećenju (hiljade događaja ili poslova u sekundi), ili na serverless-u, gde duge SSE konekcije nisu pouzdane.

### 2.4 Better Auth (Visoka)

Email i lozinka, sesije u našoj bazi, a organizacije kao plugin, umesto sopstvene implementacije koja bi duplirala model članstva.

**Nalazi tokom testiranja:**
- **Better Auth isključuje CSRF proveru kad je `NODE_ENV=test`.** Eksplicitno je uključena, pa testovi proveravaju produkcijsku zaštitu.
- **Registracija sa postojećim emailom namerno vraća isti odgovor kao uspeh,** da ne otkriva naloge. Vlasniku se zato šalje email „već imaš nalog“.
- **Neke provere prava vraćaju 401 umesto 403,** pa testovi proveravaju kod greške.

### 2.5 Upload direktno u storage (Visoka)

Fajl ne prolazi kroz naš server, pa nema opterećenja ni ograničenja veličine zahteva. Lokalni drajver imitira S3 tok (potpisan token, PUT, potvrda), pa je klijentski kod isti za oba drajvera i tok je testiran bez S3 naloga.

**Bezbednost, pokrivena testovima:** ključ objekta generiše server, veličina i tip su u potpisu, potvrda proverava stvarnu veličinu, download ima `Content-Security-Policy: sandbox`, a tuđi i nepostojeći fajl daju istu grešku.

### 2.6 Stripe (Visoka)

Webhook upisuje ID događaja i promenu stanja u istoj transakciji. Duplikat se preskače, a greška poništava sve, pa Stripe-ov retry radi ispravno. Stariji događaj ne pregazi noviji (`stripe_updated_at`). `past_due` zadržava pristup dok Stripe ponavlja naplatu.

### 2.7 Zaštita podataka u procedurama (Visoka)

Layout i stranica se renderuju paralelno, pa provera samo u layout-u ne sprečava upite (otkriveno i ispravljeno). `requireSession()` je u svakoj stranici, ali **podatke štiti `protectedProcedure`**, a `orgProcedure` proverava članstvo u bazi pri svakom pozivu. Middleware se ne koristi za auth: u njemu se vidi samo kolačić, ne i validnost sesije.

### 2.8 Testovi kroz prave puteve (Visoka)

Mock-ovi bi sakrili upravo bugove koji su nađeni: isključen CSRF, paralelni render layout-a, `.data` u build direktorijumu, gubitak događaja pre hidracije. Spolja su zamenjeni samo Stripe API i Resend.

### 2.9 CSP (Visoka)

Nonce po zahtevu, `strict-dynamic`, bez `unsafe-eval` u produkciji. Izvori (S3 bucket, Sentry) se dodaju samo kad je modul aktivan. E2E proverava da nema CSP prekršaja na glavnim stranicama.

### 2.10 Fail-fast (Visoka)

Neispravna kombinacija env-a obara start sa izlaznim kodom 1 i listom problema, umesto polu-živog servera koji na sve vraća 500.

## 3. Tehnički uticaj

- **Procesi:** web (Next.js standalone) i opciono worker (pg-boss).
- **Baza:** 14 tabela, od čega 5 jezgra i 9 modula, plus šema `pgboss`.
- **Spoljni servisi** su opcioni i aktiviraju se env-om: Resend, S3, Stripe, Sentry.
- **Testovi:** 59 unit, 78 integracionih, 14 e2e (i 10 e2e za minimalno jezgro). Pokrivenost: 80% linija, 70% grana.

## 4. Rizici i kompromisi

| Rizik | Prioritet | Ublažavanje |
|---|---|---|
| Nov kod van modula bez markera ruši uklanjanje modula | Srednji | `npm run module:verify` u CI-ju uklanja svaki modul u kopiji i pada sa tačnom lokacijom (proveren i negativnim testom) |
| `TRUSTED_IP_HEADER` bez proxy-ja omogućava zaobilaženje rate limita | Visok | Postaviti zaglavlje koje proxy prepisuje; dokumentovano |
| SSE na serverless-u se prekida | Srednji | Automatsko ponovno povezivanje; za intenzivan realtime Pusher/Ably |
| Postgres kao red i realtime pri visokom opterećenju | Srednji | Interfejsi drajvera dozvoljavaju zamenu (Redis, Inngest) bez izmene pozivalaca |
| Breaking izmene u Better Auth, Next.js i Stripe | Srednji | Dependabot, zakucana Stripe API verzija, testovi na ponašanje biblioteka |
| Lokalni storage sa više instanci | Srednji | U produkciji sa više instanci koristiti `s3` |
| `upgrade-insecure-requests` lomi produkciju preko običnog http-a | Nizak | Produkcija mora biti na https-u |

## 5. Pretpostavke

- Web aplikacija sa TypeScript timom.
- Jedan region i jedna Postgres baza.
- Pretplatnik je korisnik, ne organizacija (promena je opisana u `docs/MODULES.md`).
- Produkcija je iza https proxy-ja koji postavlja IP zaglavlje.

## 6. Spoljna pitanja

1. **Pravna obaveza čuvanja podataka:** `maintenance.cleanup` briše istekle sesije, verifikacije i napuštene uploade. Ako postoji obaveza čuvanja logova pristupa, rok treba uskladiti.
2. **Fakturisanje (Finance):** Stripe šalje račune, ali lokalni propisi mogu tražiti specifičan format ili fiskalizaciju. To bi zahtevalo dodatni webhook handler za `invoice.paid`.
3. **Email domen (Ops):** produkcijsko slanje traži verifikovan domen (SPF i DKIM) kod Resend-a.

## 7. Pravac implementacije

- **Ostaje nepromenjeno:** jezgro (auth, tRPC, šema jezgra, CSP, fail-fast) i pravilo da podatke štite procedure.
- **Menja se po potrebi:** drajveri (email, storage, jobs) preko env-a, moduli preko `npm run module`.
- **Sledeći korak, kad se pojavi drugi klijent:** prelazak na monorepo, po strukturi iz 2.1.

## 8. Preporuka

Koristiti ovaj starter kao jedan Next.js projekat sa Postgres-om kao jedinom obaveznom infrastrukturom. Za svaku novu aplikaciju ukloniti module koji nisu potrebni (`npm run module -- remove`), a spoljne servise uključivati env-om tek kad zatrebaju. Podela na monorepo je odložena do pojave drugog klijenta, a granice koje to omogućavaju već čuva ESLint. Odluke se menjaju samo ako se pojavi zahtev ili ograničenje koje ih opravdava.
