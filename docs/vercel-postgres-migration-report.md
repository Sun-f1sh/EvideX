# EvideX: Vercel/PostgreSQL migration report

Date: 2026-12-06. Environment used for verification: Node 22, Next.js 15.5.29, PostgreSQL 16 in a
local Podman container. Neon and Vercel were not available in this workspace.

## Architecture

- SQLite (`node:sqlite`) was replaced at the data-access boundary by an asynchronous PostgreSQL layer
  in `lib/db.ts`.
- `pg` is used for local/CI and `@neondatabase/serverless` for non-local (Neon) URLs. A lazy pool is
  shared per process; `max: 2` prevents per-request connection storms.
- `run/one/all` remain the application API but return promises. `run()` appends `RETURNING id` only
  for tables with an `id` column.
- `transaction()` pins a checked-out connection with `AsyncLocalStorage`, preserving atomic
  verification/report writes.
- SQLite dialect constructs are translated centrally, including placeholders, `datetime`, `date`,
  `strftime`, `json_extract`, `COLLATE NOCASE`, case-insensitive `LIKE`, and camelCase aliases.
- Timestamps remain UTC TEXT in the same format, so migrated rows and all display/report code are
  unchanged.
- The in-process six-hour timer was removed. `instrumentation.ts` no longer starts a scheduler.
- `GET /api/cron/sync` is protected by `CRON_SECRET` and a PostgreSQL advisory lock; `vercel.json`
  declares a six-hour schedule. Stale jobs are recovered after 15 minutes.

## Files changed

Created: `db/schema.postgres.sql`, `lib/postgres-schema.ts`,
`scripts/migrate-sqlite-to-postgres.mjs`, `app/api/cron/sync/route.ts`, `vercel.json`, this report and
`docs/postgres-migration-plan.md`.

Modified core/runtime: `lib/db.ts`, `lib/auth.ts`, `lib/audit.ts`, `lib/alerts.ts`,
`lib/medicines.ts`, `lib/analytics.ts`, `lib/sources.ts`, `lib/api.ts`,
`lib/verification/service.ts`, `lib/scheduler.ts`, `lib/seed-data.ts`, `instrumentation.ts`,
`next.config.mjs`, `package.json`, `package-lock.json`, `.env.example`, `README.md`,
`scripts/create-admin.mjs`, `scripts/backup-db.mjs`, `tests/verification-service.test.ts`.

Modified for async data access: every DB-reading API route under `app/api/` (including the admin,
auth, alerts, analytics, history, medicines, OCR, reports and sources routes) and every DB-reading
page under `app/(site)/`, `app/(app)/` and `app/admin/`; `app/(app)/layout.tsx` was included.

## Schema and data

- `db/schema.postgres.sql` and the generated `lib/postgres-schema.ts` contain 23 tables, the
  annotation ledger, `app_migrations`, and the dashboard view.
- `scripts/migrate-sqlite-to-postgres.mjs` creates a verified SQLite backup, preserves IDs and
  relationships, uses `ON CONFLICT DO NOTHING`, resets sequences and verifies counts/orphans.
- Migrated local counts: 170 medicines, 25 batches, 404 alerts, 39 verification requests,
  390 findings, 256 sources, 6 annotations, 39 reports, 71 audit rows, 6 config keys, 2 migrations.
- A second `--apply` run inserted 0 and skipped 1679 existing rows; counts and orphan checks passed.

## Verification performed

| Check | Result |
| --- | --- |
| `npm run typecheck` | passed |
| `npm test` | 64/64 passed (7 files), including 4 PostgreSQL integration tests |
| `npm run build` | passed |
| Homepage and `/api/health` | 200, database up, integrity ok |
| Registration | 201, session cookie and verification token created |
| Email verification | 200 |
| Login / logout | 200 / 200; new session after login |
| Verification persistence | request 40, report `EVX-2026-000040`, findings and sources stored |
| History | 200 after restarting the production server; same row returned |
| Report page | 200 with report number |
| PDF | 200, application/pdf, 9 pages |
| CSV | 200, text/csv, reports + findings |
| OCR scan | 201, server re-parsed batch/manufacturer/dates and stored scan |
| Alerts API | 200 |
| Analytics API | 200 after fixing the `strftime` translation |
| Admin overview | 200 after fixing `datetime('now','-1 day')` |
| Admin audit/users/config | 200 |
| Admin jobs/sources APIs | 200 |
| Standard user → `/admin` | 307 redirect; `/api/admin/users` 403 |
| Anonymous admin API | 401 |
| Cross-origin verification | 403 |
| Cron without secret | 401 |
| Cron concurrent invocation | first 200, second 409 (`sync_already_running`) |
| Cron actual pass | completed; openFDA enforcement + label both succeeded |
| Production restart | PostgreSQL data and sessions persisted; homepage/login/dashboard/history 200 |
| Admin provisioning script | created a Super Administrator; login returned `super_admin` |

Browser UI was not visually inspected; checks were HTTP and server-rendered HTML/title plus API
responses. Admin and QA accounts used for these checks were local test data.

## Environment variables

Required: `DATABASE_URL`, `SESSION_SECRET`, `APP_URL`, `CRON_SECRET`. Optional: `OPENFDA_API_KEY`,
`ADMIN_EMAIL`/`ADMIN_PASSWORD` for provisioning, `REGISTRATION_ENABLED`, `CONTACT_INBOX`, `MAIL_MODE`.
`SQLITE_PATH` is only for the legacy backup/migration scripts. See `.env.example`.

## Not verified here

- Neon connectivity, pooled URL behaviour, WebSocket driver on Vercel, and Neon cold starts.
- Vercel build/runtime, cron registration, and production function time limits.
- HTTPS cookie behaviour on the deployed origin.
- SMTP delivery (no SMTP transport is bundled; reset links are returned only outside production).
- CDSCO/NPPA/WHO ingestion (no public machine-readable API; unchanged).

These must be checked after the Neon project and Vercel project exist. The application is not claimed
production-ready until those deployment checks pass.
