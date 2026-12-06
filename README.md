# EvideX

Medicine intelligence, verification and regulatory monitoring platform.

EvideX compares what is printed on a medicine pack with provenance-labelled reference records and
active regulatory alerts, then stores a numbered evidence report. It is a working application with a
persistent database, server-enforced authentication and role-based access control, real external
integrations where a legitimate public interface exists, and explicit limitations everywhere a
deterministic answer is not possible.

> EvideX does **not** certify authenticity, replace laboratory testing, or confirm regulatory
> approval. A reference match is not proof that a physical pack is genuine, and the absence of a
> match is not proof that it is falsified.

---

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 3 with brand tokens, DM Serif Display + Inter (self-hosted via Fontsource) |
| Database | PostgreSQL 16-compatible, through `pg` locally/CI and `@neondatabase/serverless` on Vercel |
| Auth | Supabase Auth for identity, email verification and password reset; Neon PostgreSQL stores EvideX profiles, roles and permissions |
| OCR | tesseract.js (WASM) running in the browser; the server stores text and extracted fields only |
| Reports | PDFKit (server-rendered PDF) and a hand-written CSV writer |
| Tests | Vitest unit tests (engine, permissions, CSV, validation) |
| Runtime | Node.js ≥ 22.5 (Vercel Node 22) |

## Quick start

```bash
npm install
cp .env.example .env.local           # then set DATABASE_URL and SESSION_SECRET
npm run admin:create                 # applies the PostgreSQL schema and creates the administrator
npm run ocr:setup                    # vendors the tesseract worker/core + English model
npm run dev                          # http://127.0.0.1:3000
```

`npm run dev` binds to loopback only. The PostgreSQL schema, RBAC rows and official data-source
definitions are applied idempotently on first request. Simulated demonstration medicines and alerts
are not seeded in production unless `SEED_SIMULATED_DATA=1`. The application never writes to the
deployment filesystem.

### Environment (`.env.local`)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase project URL and publishable key used for Supabase Auth |
| `SESSION_SECRET` | Legacy/compatibility secret; retained for existing local tooling |
| `DATABASE_URL` | PostgreSQL URL. Use the Neon **pooled** URL on Vercel. SQLite URLs are rejected |
| `DATABASE_DRIVER` | Optional: `neon` or `pg`. Unset selects Neon for `*.neon.tech` and node-postgres otherwise |
| `APP_URL` | Canonical origin, used for same-origin checks and emailed links. Required in production |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Initial administrator provisioning (password is hashed on creation) |
| `OPENFDA_API_KEY` | Optional; raises the openFDA rate limit. Never exposed to the browser |
| `CRON_SECRET` | Bearer token required by `/api/cron/sync`; generate with `openssl rand -hex 32` |
| `AUTO_SYNC` | `1`/`0` — allows the cron route to run synchronisation |
| `SYNC_INTERVAL_HOURS` | Informational; the schedule is declared in `vercel.json` |
| `MAIL_MODE` | `smtp` in production; `console` is a development-only mode |
| `SMTP_HOST`, `SMTP_PORT` | Relay host and port (587 STARTTLS, 465 implicit TLS) |
| `SMTP_SECURE`, `SMTP_REQUIRE_TLS` | TLS mode; both are inferred from the port when omitted |
| `SMTP_USER`, `SMTP_PASSWORD` | Relay credentials; set both or neither |
| `SMTP_FROM`, `SMTP_FROM_NAME` | Sender address and display name |
| `REGISTRATION_ENABLED` | `0` disables self-service registration |
| `SEED_SIMULATED_DATA` | `1` seeds the simulated demonstration medicines/alerts. Off by default in production |

`.env.local` is git-ignored. No secret is ever placed in `NEXT_PUBLIC_*`.

## Vercel deployment

A complete walkthrough (Neon project, pooled URL, Vercel variables, SMTP provider and verification
commands) is in [`docs/neon-vercel-setup.md`](docs/neon-vercel-setup.md).

1. Create a Neon project and copy its **pooled** connection string (hostname contains `-pooler`),
   including `sslmode=require`.
2. In Vercel → Project → Settings → Environment Variables, set `DATABASE_URL`, `SESSION_SECRET`,
   `APP_URL` (the production origin), `CRON_SECRET`, `MAIL_MODE=smtp` and the `SMTP_*` variables, and
   optionally `OPENFDA_API_KEY`. Set `ADMIN_EMAIL`/`ADMIN_PASSWORD` only while running the admin
   provisioning command. Set the same variables for the Preview environment.
3. Apply the schema and create the administrator against that database:

   ```bash
   DATABASE_URL='postgresql://...' npm run admin:create
   DATABASE_URL='postgresql://...' npm run db:migrate:postgres -- --apply  # if importing SQLite data
   ```

4. Deploy the repository. The build command (`npm run build`) runs `npm run ocr:setup` before
   `next build`, so the Tesseract worker, WASM cores and English model are generated from installed
   packages on Vercel. `vercel.json` declares the six-hour cron at `/api/cron/sync`; Vercel sends
   `Authorization: Bearer $CRON_SECRET`. The route returns 401 without it and 409 when another pass
   holds the advisory lock.
5. Verify `GET /api/health` returns `status: "ok"`, `checks.schema.missingTables` is empty, and
   `checks.mail.configured` is `true`. Then test registration → verification email → sign-in, and a
   password reset end to end.

The build does not need a writable filesystem. Do not configure `DATABASE_PATH` on Vercel; it is only
used by the legacy SQLite backup/migration scripts. Production never starts an in-process scheduler
and never falls back to SQLite or to console email delivery.

## Roles and permissions

Five roles with a strict rank ladder; an actor can never act on a peer or a superior.

| Role | Rank | Representative permissions |
| --- | --- | --- |
| Standard User | 10 | verify, read database/alerts/sources, own history and reports |
| Pharmacist / Professional | 20 | as above (professional workflow access) |
| Analyst | 30 | read all verifications/reports, draft alerts, trigger synchronisation |
| Administrator | 40 | users, medicine records, alert publication, audit, config review |
| Super Administrator | 50 | everything, including `config.manage` and `sources.manage` |

The full matrix lives in `lib/permissions.ts` and is the single source of truth for both server
checks and UI affordances. UI affordances are cosmetic; every mutation re-checks permission on the
server. Role assignment is limited to roles strictly below the actor's rank, self-modification is
rejected, and the last active Super Administrator cannot be demoted.

## Architecture

```
app/
  (site)/            public marketing site (landing, features, how it works, data sources, about, contact)
  (auth)/            login, register, forgot/reset password, verify email
  (app)/app/         authenticated workspace (dashboard, verify, smartscan, database, alerts,
                     analytics, history, reports, sources, settings)
  admin/             administrator console with its own navigable shell
  api/               REST endpoints (see below)
components/
  ui/                design-system primitives, icons, charts, modal, toast, pagination
  site/              public chrome and page sections
  app/               workspace shell, verification result, SmartScan, tables, settings
  admin/             administration clients
lib/
  db.ts              pooled PostgreSQL connection, dialect adapter, transactions, advisory locks
  auth.ts            password hashing, sessions, tokens, permission guards
  permissions.ts     roles, permissions, rank helpers
  verification/      text similarity, deterministic engine, persistence service
  ocr/               server-side re-parse of extracted text
  reports/           CSV writer/parser and PDF renderer
  sources.ts         openFDA / RxNorm integrations and synchronisation jobs
  analytics.ts       dashboard, analytics and admin snapshots
  audit.ts           append-only audit writer and query
db/schema.sql        legacy SQLite schema (retained for backup/recovery)
db/schema.postgres.sql  idempotent PostgreSQL schema
scripts/             admin provisioning, OCR setup, SQLite backup, SQLite → PostgreSQL migration
tests/               Vitest unit and PostgreSQL integration tests
```

### Database

Normalised PostgreSQL schema (see `db/schema.postgres.sql`): `roles`, `permissions`, `role_permissions`, `users`,
`sessions`, `auth_tokens`, `manufacturers`, `licences`, `data_sources`, `medicines`, `batches`,
`regulatory_alerts`, `verification_requests`, `verification_findings`, `verification_sources`,
`ocr_scans`, `reports`, `sync_jobs`, `audit_logs`, `app_config`, `contact_messages`, plus the
`v_dashboard_counts` view.

Initialisation is idempotent (`CREATE TABLE IF NOT EXISTS`), runs once per process and never drops
data. The applied schema is recorded as a hash of the DDL, so an embedded schema change is re-applied
on the next cold start while unchanged deployments skip the DDL round trips. Foreign keys are
enforced. Multi-record writes use PostgreSQL transactions; session and verification writes share one
pooled connection through `AsyncLocalStorage`.

Connection management is serverless-aware:

- `*.neon.tech` hosts use `@neondatabase/serverless` over WebSocket (with `ws` only as a fallback
  when the runtime has no global `WebSocket`); a `-pooler` hostname is reported by the health check.
- every other PostgreSQL URL uses `pg`, with TLS required for remote hosts unless `sslmode=disable`.
- the pool is created lazily once per instance (`max: 2`, 10s connect timeout) and recycled after a
  fatal connection error; read-only queries retry once on a transient connection failure, writes are
  never retried automatically.
- `GET /api/health` and the production startup hook verify connectivity plus all 23 tables and the
  dashboard view, and return `503` when the database or schema is not ready.
- `DATABASE_URL` must be PostgreSQL. A SQLite URL produces a configuration error; there is no
  runtime fallback.

### Email delivery

Transactional email uses `nodemailer` over SMTP. Production requires `MAIL_MODE=smtp` plus
`SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` and `SMTP_FROM_NAME` (and `SMTP_USER`/`SMTP_PASSWORD` when the
relay authenticates). TLS is inferred from the port and can be set explicitly with `SMTP_SECURE` and
`SMTP_REQUIRE_TLS`.

- Verification links expire after 24 hours; password-reset links expire after 1 hour. Both are
  single-use, stored only as SHA-256 hashes, and re-issued only with the `rate-limit` rules in place.
- If SMTP is missing or invalid in production, registration and reset requests return
  `503 mail_not_configured`; they never fall back to console mode and never report success.
- An SMTP rejection returns `502 mail_delivery_failed` (or, for registration, an honest “account
  created, verification email not delivered” response). Logs contain the template, a redacted
  recipient and an SMTP error code only — never credentials or action tokens.
- Production API responses never include verification or reset links. Development console mode logs
  the link and returns it to the requesting session so the flow can be tested without a relay.
- HTML and plain-text templates live in `lib/mail-templates.ts`; delivery and configuration live in
  `lib/mail.ts`.

### OCR assets

SmartScan runs tesseract.js in the browser and requires a worker script, WASM cores and English
trained data. `npm run ocr:setup` copies them from the installed `tesseract.js`,
`tesseract.js-core` and `@tesseract.js-data/eng` packages into `public/tesseract/` and writes a
`manifest.json` with sizes and SHA-256 digests. `npm run build` runs this step automatically, so a
clean Git deployment needs no committed binaries. Missing or truncated assets fail the build; the
client validates the manifest before starting a worker and has no third-party CDN fallback. Generated
assets stay git-ignored; `npm run ocr:check` verifies an existing directory without rewriting it.

### Moving existing SQLite data

The original `data/evidex.db` is never modified. The migration script takes a verified SQLite backup,
preserves primary keys and relationships, inserts with `ON CONFLICT DO NOTHING` so reruns are safe,
advances identity sequences, and reports counts and orphan checks:

```bash
DATABASE_URL='postgresql://...' npm run db:migrate:postgres                # dry run
DATABASE_URL='postgresql://...' npm run db:migrate:postgres -- --apply    # migrate
```

Backups are written under `data/backups/evidex-pre-postgres-<timestamp>.db`. Keep them until the
PostgreSQL deployment has been verified.

### Verification engine

Deterministic evidence gates, no generative model and no confidence percentage (`engine_version =
evidence-v2`):

- identity is resolved before classification; a high name similarity cannot compensate for a batch,
  manufacturer, composition, strength or dosage-form contradiction;
- batch agreement is exact after normalisation. A one-character difference is reported as a near
  match requiring manual verification, never as a match. A missing batch is not evidence of
  falsification;
- only a traceable enforcement record from a source categorised as `enforcement` can produce an
  official alert outcome. Traceability requires an issuing authority, source identifier, publication
  date, valid HTTPS URL and retrieval date; otherwise the record is listed as untraceable and not
  applied;
- product, batch and manufacturer scopes are distinct. Batch-specific notices apply only to the exact
  batch; product notices require an established product identity; manufacturer notices require the
  firm to be confirmed. Alerts that resemble the product but cannot be tied to it are returned as
  reviewed-but-not-applied with the reason;
- drug-label records are reference information, never regulatory alerts; FDA enforcement, FDA label,
  NLM RxNorm terminology and simulated data carry separate `evidence_categories`;
- simulated alert records are excluded from classification entirely. Simulated and user-submitted
  medicine references can never produce `official_alert` or `no_alert_found`;
- five documented classifications: **Official Alert Match**, **Potential Discrepancy**, **Reference
  Information Matched**, **No Matching Reference Found**, **Insufficient Information**;
- each result also carries a categorical evidence level: `official`, `strong`, `partial`,
  `demonstration`, `none` or `insufficient`. It is not a score and not a probability of authenticity;
- blank fields are reported as *not provided*, never as failures; every finding carries an
  explanation, source and severity, and every result carries missing information, uncertainty,
  recommended next steps, searched sources and limitations.

Legacy verification rows created before this change keep their stored classification and are marked
`legacy-evidence-v1`; their alert linkage and uncertainty notes were not recorded and are not
reconstructed.

### Data sources

| Source | Status | Notes |
| --- | --- | --- |
| FDA openFDA — enforcement (recalls) | Implemented, syncable | Official source; alert ingestion with provenance |
| FDA openFDA — drug label | Implemented, syncable | Official source; reference medicine records |
| NLM RxNorm | Implemented (name lookup + probe) | No key required; used for name normalisation |
| CDSCO (India) | Documented, no public API | Disabled; manual entry with traceable source only |
| NPPA (India) | Documented, no public API | Disabled |
| WHO medical product alerts | Documented, no public API | Disabled |
| EvideX simulated dataset | Internal, no network | Labelled simulation used for demonstration |

Synchronisation records every run in `sync_jobs` (seen/created/updated/skipped, error, log). Manual
runs are rate limited. Scheduled runs are invoked by Vercel Cron at `/api/cron/sync`; a
**transaction-scoped** advisory lock (released by the server at COMMIT/ROLLBACK and therefore safe
behind the Neon pooler) prevents duplicate concurrent passes, and stale jobs are recovered after 15
minutes. Credentials are
read from server environment variables only.

## API (representative)

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/register`, `/login`, `/logout`, `/forgot-password`, `/reset-password`, `/verify-email`, `/resend-verification`; `GET /api/auth/me`; `PATCH /api/auth/profile`, `/password` |
| Verification | `POST /api/verify` |
| Medicines | `GET/POST /api/medicines`, `GET/PATCH/DELETE /api/medicines/:id`, `POST /api/medicines/import`, `GET /api/medicines/export` |
| Alerts | `GET/POST /api/alerts`, `GET/PATCH/DELETE /api/alerts/:id` |
| History | `GET/DELETE /api/history`, `GET/DELETE /api/history/:id` |
| SmartScan | `GET/POST /api/ocr/scans` |
| Analytics | `GET /api/analytics`, `GET /api/analytics/export` |
| Reports | `GET /api/reports`, `GET /api/reports/:id/pdf`, `GET /api/reports/:id/csv` |
| Sources | `GET /api/sources`, `PATCH /api/sources/:key`, `POST /api/sources/:key/test`, `POST /api/sources/:key/sync` |
| Administration | `GET /api/admin/stats`, `GET /api/admin/users`, `PATCH /api/admin/users/:id`, `GET/POST /api/admin/jobs`, `GET/PATCH /api/admin/config`, `GET /api/admin/audit` |
| System | `GET /api/health` |

All responses use `{ ok: true, data }` or `{ ok: false, error: { message, code, details? } }`.
State-changing requests are same-origin checked, validated with Zod, rate limited where relevant and
audited. Role permissions are enforced per route.

## Security

- scrypt (N=16384, r=8, p=1) password hashes with per-password salt; constant-time comparison;
- session tokens are random 256-bit values, stored only as SHA-256 digests, in an httpOnly,
  SameSite=Lax cookie with a seven-day expiry; password changes revoke other sessions;
- account lockout after five failed sign-ins for 15 minutes;
- email verification and password-reset tokens are single-use, hashed and time-limited;
- server-side RBAC, rank restrictions, CSRF-style origin checks, Zod validation, security headers;
- rate limiting on authentication, contact and synchronisation endpoints;
- OCR uploads are validated client- and server-side; images are never uploaded or stored;
- audit logs are append-only in the application, with sensitive metadata keys redacted;
- maintenance mode is enforced in the API wrapper, not the UI.

## Testing and checks

```bash
npm run test        # Vitest unit and PostgreSQL integration tests
npm run typecheck   # tsc --noEmit
npm run build       # OCR assets + production build
npm run ocr:check   # verify generated OCR assets against the manifest
npm run db:backup   # consistent SQLite backup of the legacy database
```

Vitest covers the engine's fifteen classification scenarios and regression guards (simulated data,
batch identity, alert relevance, drug labels, expiry and missing alerts), the role/permission matrix,
CSV export/import escaping, validation rules, and an integration test that runs the real service
against a dedicated PostgreSQL database and reads back the stored request, findings and sources.
The integration test refuses a non-local `TEST_DATABASE_URL` because it truncates test tables:

```bash
TEST_DATABASE_URL='postgresql://postgres:...@127.0.0.1:5432/evidex_test' npm run test
```

Newer suites cover SMTP configuration, mocked delivery success/failure and production response
privacy; PostgreSQL-only configuration and Neon driver selection; authentication token hashing,
expiry, purpose scoping and single use; and OCR asset preparation, hashes and worker references.

### Testing against Neon

Local PostgreSQL does not prove Neon connectivity. The Neon suite is skipped unless
`NEON_TEST_DATABASE_URL` is set, and it only writes inside rolled-back transactions using temporary
tables:

```bash
NEON_TEST_DATABASE_URL='postgresql://...-pooler...neon.tech/evidex?sslmode=require' npm run test:neon
```

It checks the Neon driver, all tables and the dashboard view, transactions (commit, rollback and
foreign-key rejection), concurrent queries, and pool reconnection. Use a dedicated Neon branch or
database, not production.

## Seeded demonstration references

- **Zincovit** — batch `ZVT26190` — reference `SIM-1013`
- **Chericof** — batch `L60645` — reference `SIM-1014`
Both are stored with `record_type = 'simulated'`, labelled as simulated throughout the interface, and
can never yield a clean verification outcome. They must never be presented as officially
authenticated medicines.

The demonstration set is only seeded when `SEED_SIMULATED_DATA=1` (off by default in production);
official data sources and configuration defaults are always provisioned. Seeded licences carry the
holder `Simulated reference (not a regulator)` and an `SIM-` prefixed number.

## Known limitations

- Vercel Cron runs at most once per schedule; an invocation that exceeds its 60-second limit may be
  cut off. The next pass recovers the stale job row after 15 minutes. Large backfills should be run
  manually or split across invocations.
- OCR runs on-device; accuracy depends on image quality and the vendored English model. OCR text is
  treated as unverified input.
- CDSCO, NPPA and WHO publish no documented machine-readable API, so no automated ingestion is
  claimed for them.
- Official enforcement coverage is U.S.-centric (openFDA). There is no automated Indian regulatory
  ingestion, so a clean result is not evidence of Indian approval or safety.
- FDA enforcement records do not expose a structured batch field; batch scope is taken only from an
  explicit lot/batch statement in the source text, otherwise it is recorded as `unknown`.
- FDA drug-label records describe U.S. marketed labelling and carry no batch or authenticity data.
- Nine verification records created before the evidence engine remain as legacy rows; one of them is
  an `official_alert` whose stored linkage cannot be verified against the new traceability rules.
- Email delivery is implemented over SMTP, but no provider credentials are included. Until
  `SMTP_*` is configured in the deployment, registration and reset requests fail explicitly with
  `mail_not_configured` instead of pretending to send. Delivery has been tested against a mocked
  transport, not a live provider.
- Neon and Vercel have not been exercised by this repository's local checks. The Neon suite and the
  deployment checklist exist, but running them requires Neon and Vercel credentials.
- Batch-level coverage in public datasets is partial; many legitimate batches will not appear.
- The platform provides evidence summarisation, not regulatory or laboratory determination.
