<<<<<<< HEAD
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
| Database | SQLite through Node's built-in `node:sqlite` (no native addons), WAL mode |
| Auth | Custom server sessions: scrypt password hashes, SHA-256 session tokens, httpOnly cookie |
| OCR | tesseract.js (WASM) running in the browser; the server stores text and extracted fields only |
| Reports | PDFKit (server-rendered PDF) and a hand-written CSV writer |
| Tests | Vitest unit tests (engine, permissions, CSV, validation) |
| Runtime | Node.js ≥ 22.5 (developed on Node 24) |

## Quick start

```bash
npm install
node scripts/create-admin.mjs        # writes admin credentials into .env.local
npm run ocr:setup                    # vendors the tesseract worker/core + English model
npm run dev                          # http://127.0.0.1:3000
```

`npm run dev` binds to loopback only. The database is created and seeded on first request
(`data/evidex.db`), including the demonstration dataset and source register.

### Environment (`.env.local`)

| Variable | Purpose |
| --- | --- |
| `SESSION_SECRET` | Server-side secret used for session token hashing |
| `APP_URL` | Canonical origin, used for same-origin checks and emailed links |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Initial administrator provisioning (password is hashed on creation) |
| `OPENFDA_API_KEY` | Optional; raises the openFDA rate limit. Never exposed to the browser |
| `AUTO_SYNC` | `1`/`0` — scheduled source synchronisation |
| `SYNC_INTERVAL_HOURS` | Scheduler interval (default 6) |
| `MAIL_MODE` | `console` (default) or `smtp` |
| `REGISTRATION_ENABLED` | `0` disables self-service registration |

`.env.local` is git-ignored. No secret is ever placed in `NEXT_PUBLIC_*`.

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
  db.ts              connection, migrations, config, transactions, backups path
  auth.ts            password hashing, sessions, tokens, permission guards
  permissions.ts     roles, permissions, rank helpers
  verification/      text similarity, deterministic engine, persistence service
  ocr/               server-side re-parse of extracted text
  reports/           CSV writer/parser and PDF renderer
  sources.ts         openFDA / RxNorm integrations and synchronisation jobs
  analytics.ts       dashboard, analytics and admin snapshots
  audit.ts           append-only audit writer and query
db/schema.sql        idempotent schema
scripts/             admin provisioning, OCR asset setup, database backup
tests/               Vitest unit tests
```

### Database

Normalised SQLite schema (see `db/schema.sql`): `roles`, `permissions`, `role_permissions`, `users`,
`sessions`, `auth_tokens`, `manufacturers`, `licences`, `data_sources`, `medicines`, `batches`,
`regulatory_alerts`, `verification_requests`, `verification_findings`, `verification_sources`,
`ocr_scans`, `reports`, `sync_jobs`, `audit_logs`, `app_config`, `contact_messages`, plus the
`v_dashboard_counts` view.

Initialisation is idempotent (`CREATE TABLE IF NOT EXISTS`), runs once per process and never drops
data. Foreign keys are enforced, WAL is enabled and writes use immediate transactions where
consistency matters.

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
runs are rate limited; scheduled runs are started by `instrumentation.ts`. Credentials are read from
server environment variables only.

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
npm run test        # Vitest unit tests
npm run typecheck   # tsc --noEmit
npm run build       # production build
npm run db:backup   # checkpoint WAL and copy the database (keeps the ten newest)
```

Vitest covers the engine's fifteen classification scenarios and regression guards (simulated data,
batch identity, alert relevance, drug labels, expiry and missing alerts), the role/permission matrix,
CSV export/import escaping, validation rules, and an integration test that runs the real service
against a temporary SQLite database and reads back the stored request, findings and sources. Tests do
not use the network or the development database.

## Seeded demonstration references

- **Zincovit** — batch `ZVT26190` — reference `SIM-1013`
- **Chericof** — batch `L60645` — reference `SIM-1014`
# EvideX
Both are stored with `record_type = 'simulated'`, labelled as simulated throughout the interface, and
can never yield a clean verification outcome. They must never be presented as officially
authenticated medicines.

## Known limitations

- SQLite is used as a single-node persistent store; horizontal scaling would require a migration to a
  client/server database.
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
- Email delivery defaults to console mode; verification and reset links are surfaced in development
  responses. A production deployment must configure an SMTP transport.
- Batch-level coverage in public datasets is partial; many legitimate batches will not appear.
- The platform provides evidence summarisation, not regulatory or laboratory determination.
=======
# EvideX
>>>>>>> origin/main
