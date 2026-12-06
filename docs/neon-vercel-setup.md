# Neon + Vercel + SMTP deployment checklist

This document covers the parts that cannot be verified from a local checkout: a real Neon database,
Vercel hosting and a live SMTP relay. Everything in the application is implemented; the steps below
are the remaining operator actions.

> Do not put credentials in Git, `.env.example`, screenshots or chat. Use Vercel environment
> variables or a local untracked `.env.local`.

---

## 1. Neon database

1. Create a Neon project in the region closest to the Vercel function region (for example
   `eu-central-1` with Vercel `fra1`).
2. In **Connect**, choose the **Pooled connection** and copy the string. It looks like:

   ```
   postgresql://USER:PASSWORD@ep-xxx-pooler.eu-central-1.aws.neon.tech/evidex?sslmode=require
   ```

   Keep `sslmode=require` and the `-pooler` hostname. The application detects `*.neon.tech` and uses
   `@neondatabase/serverless`; pooled hosts are reported as `pooled: true` by `/api/health`.
3. Apply the schema and provision the first administrator from a trusted machine:

   ```bash
   DATABASE_URL='postgresql://…-pooler….neon.tech/evidex?sslmode=require' \
   ADMIN_EMAIL='admin@your-domain.example' \
   ADMIN_PASSWORD='<a strong password you generate>' \
   npm run admin:create
   ```

4. If you are importing the legacy SQLite data, take a backup first, then dry-run and apply:

   ```bash
   npm run db:backup
   DATABASE_URL='postgresql://…' npm run db:migrate:postgres
   DATABASE_URL='postgresql://…' npm run db:migrate:postgres -- --apply
   ```

   The script preserves IDs, uses `ON CONFLICT DO NOTHING`, resets sequences and reports counts and
   orphans. It never modifies the SQLite file.

### Test the application against Neon

Use a **dedicated branch or database**, never production. The suite applies the idempotent schema and
only writes to temporary tables inside transactions that are rolled back.

```bash
NEON_TEST_DATABASE_URL='postgresql://…-pooler….neon.tech/evidex_test?sslmode=require' \
  npm run test:neon
```

It verifies:

- the Neon serverless driver connects and `/api/health`-equivalent checks pass;
- all 23 application tables and `v_dashboard_counts` exist;
- transactions commit/rollback, foreign keys reject invalid children (`23503`);
- eight concurrent queries succeed on the pooled connection;
- the pool reconnects after being closed (`closeDb()` then query).

If the suite is skipped, `NEON_TEST_DATABASE_URL` was not set or was not a `*.neon.tech` URL.

---

## 2. SMTP relay

Any provider with SMTP credentials works (Postmark, Amazon SES, Mailgun, SendGrid, Brevo, Fastmail,
Google Workspace). Create a sending domain, verify it, and create an SMTP user.

| Variable | Required | Example | Notes |
| --- | --- | --- | --- |
| `MAIL_MODE` | yes | `smtp` | `console` is rejected in production |
| `SMTP_HOST` | yes | `smtp.postmarkapp.com` | Provider SMTP hostname |
| `SMTP_PORT` | yes | `587` | 587 STARTTLS, 465 implicit TLS |
| `SMTP_SECURE` | no | `false` | Defaults to `true` only for port 465 |
| `SMTP_REQUIRE_TLS` | no | `true` | Defaults to `true` when not secure |
| `SMTP_USER` | usually | provider token | Set together with the password |
| `SMTP_PASSWORD` | usually | provider token | Never logged |
| `SMTP_FROM` | yes | `no-reply@your-domain.example` | Must be authorised by the relay |
| `SMTP_FROM_NAME` | yes | `EvideX` | Display name |
| `APP_URL` | yes | `https://evidex.your-domain.example` | Used for emailed links |

Behaviour:

- Missing/invalid configuration → registration, resend and reset endpoints return
  `503 mail_not_configured` (a reset request still returns the generic, non-enumerating response
  only after the configuration check passes).
- SMTP rejection → `502 mail_delivery_failed` for resend; registration returns `201` with
  `verification.sent: false` because the account was already created; reset requests keep the same
  response as an unknown address and the failure is audited server-side.
- No response contains a token or action URL in production. Logs contain a redacted recipient, the
  template name and an SMTP code.
- Verification links last 24 hours; reset links last 1 hour; both are single-use and hashed.

Test with a temporary mailbox after deployment: register, receive the verification email, open the
link, sign in, request a password reset, open it, change the password, confirm the old session is
revoked.

---

## 3. Vercel project

Environment variables for **Production** (repeat the non-secret values for **Preview**; use a
separate Neon branch/database if possible):

```
DATABASE_URL=postgresql://…-pooler….neon.tech/evidex?sslmode=require
SESSION_SECRET=<openssl rand -hex 32>
APP_URL=https://evidex.your-domain.example
CRON_SECRET=<openssl rand -hex 32>
MAIL_MODE=smtp
SMTP_HOST=…
SMTP_PORT=587
SMTP_SECURE=false
SMTP_REQUIRE_TLS=true
SMTP_USER=…
SMTP_PASSWORD=…
SMTP_FROM=no-reply@your-domain.example
SMTP_FROM_NAME=EvideX
# optional
OPENFDA_API_KEY=…
AUTO_SYNC=1
REGISTRATION_ENABLED=1
# optional: seed the simulated demonstration medicines/alerts (off by default in production)
# SEED_SIMULATED_DATA=1
```

The bootstrap always provisions the official data-source definitions, configuration defaults and RBAC
rows. Simulated demonstration medicines and alerts are seeded only when `SEED_SIMULATED_DATA=1`, so a
live deployment cannot present demo products as reference data by accident.

Do not set `ADMIN_EMAIL`/`ADMIN_PASSWORD` as long-lived Vercel variables; use them only for the
one-off `npm run admin:create` command.

`vercel.json` sets `buildCommand` to `npm run build`, which runs `npm run ocr:setup` before
`next build`. That generates `public/tesseract/` (worker, WASM cores, English model, manifest) from
npm packages on the build machine. The directory is git-ignored on purpose; no binaries need to be
committed. A failed asset preparation fails the deployment instead of shipping a broken SmartScan.
No process writes to the deployment filesystem at runtime.

The cron job runs at `0 */6 * * *` and calls `/api/cron/sync` with
`Authorization: Bearer $CRON_SECRET`. A transaction-scoped PostgreSQL advisory lock
(`pg_try_advisory_xact_lock`, released by the server at COMMIT/ROLLBACK, which is what makes it safe
behind the Neon pooler) prevents overlapping passes; a second concurrent call returns `409`. The
route returns `503` when `CRON_SECRET` is unset.

### Post-deployment verification

1. `GET /api/health` → `200`, `status: "ok"`, `checks.database: "up"`, empty
   `checks.schema.missingTables`, `checks.schema.missingViews`, `checks.mail.configured: true`,
   `checks.driver: "neon"`, `checks.pooled: true`.
2. Homepage and sign-in render; `POST /api/auth/register` with a real mailbox creates the account and
   an email arrives.
3. Verification link works once; a second use returns `invalid_token`.
4. Sign in, run a verification, open its report (PDF and CSV), check history and alerts.
5. Request a password reset; confirm it arrives and that the old password no longer works.
6. `POST /api/cron/sync` without the bearer token → `401`; with the token → `200` or `409` if a pass
   is already running.
7. SmartScan: open `/app/smartscan`, upload a pack image, and confirm OCR initialises without
   network requests to `tessdata.projectnaptha.com` or `cdn.jsdelivr.net` (check the browser network
   panel). The manifest request `/tesseract/manifest.json` must return `200`.

Anything not covered above — dashboard analytics, admin RBAC, audit log, cross-origin rejection —
was verified locally against a production build (see the final report) but should be re-checked on
the deployment origin.

---

## 4. Rollback

- Keep the SQLite database and its verified backups; they are untouched by the migration.
- Vercel retains previous deployments; promote the previous build to roll back.
- Neon supports branches and point-in-time restore. Do not delete the old branch until the
  deployment has been verified for a full working day.
