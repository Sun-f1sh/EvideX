-- EvideX relational schema (SQLite 3, WAL).
-- All statements are idempotent so the runner can apply them safely on boot.
PRAGMA foreign_keys = ON;

-- ── Identity and access ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS roles (
  id          INTEGER PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  rank        INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS permissions (
  id          INTEGER PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id       INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  name            TEXT NOT NULL,
  role_id         INTEGER NOT NULL REFERENCES roles(id),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  organisation    TEXT,
  email_verified_at TEXT,
  last_login_at   TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until    TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  ip          TEXT,
  user_agent  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('email_verification','password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  used_at    TEXT
);

-- ── Reference data ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS manufacturers (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  country         TEXT,
  notes           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_manufacturers_norm ON manufacturers(normalized_name);

CREATE TABLE IF NOT EXISTS licences (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  number          TEXT NOT NULL,
  type            TEXT,
  holder          TEXT,
  manufacturer_id INTEGER REFERENCES manufacturers(id) ON DELETE SET NULL,
  authority       TEXT,
  valid_from      TEXT,
  valid_to        TEXT,
  source_url      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS data_sources (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  key               TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  kind              TEXT NOT NULL CHECK (kind IN ('official','licensed','simulated','internal')),
  authority         TEXT NOT NULL,
  evidence_category TEXT,
  description       TEXT NOT NULL DEFAULT '',
  base_url          TEXT,
  docs_url          TEXT,
  enabled           INTEGER NOT NULL DEFAULT 0,
  syncable          INTEGER NOT NULL DEFAULT 0,
  requires_key      INTEGER NOT NULL DEFAULT 0,
  credential_env    TEXT,
  status            TEXT NOT NULL DEFAULT 'not_configured',
  coverage_note     TEXT,
  reliability       TEXT NOT NULL DEFAULT 'unknown',
  rate_limit_note   TEXT,
  last_synced_at    TEXT,
  last_sync_status  TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS medicines (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  brand           TEXT,
  normalized_name TEXT NOT NULL,
  composition     TEXT,
  strength        TEXT,
  dosage_form     TEXT,
  manufacturer_id INTEGER REFERENCES manufacturers(id) ON DELETE SET NULL,
  category        TEXT,
  record_type     TEXT NOT NULL CHECK (record_type IN ('official','licensed','simulated','user_submitted')),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  description     TEXT,
  data_source_id  INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
  source_url      TEXT,
  source_ref      TEXT,
  retrieved_at    TEXT,
  published_at    TEXT,
  last_updated_at TEXT,
  completeness    INTEGER NOT NULL DEFAULT 0,
  risk_note       TEXT,
  created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_medicines_norm ON medicines(normalized_name);
CREATE INDEX IF NOT EXISTS idx_medicines_type ON medicines(record_type, status);
CREATE INDEX IF NOT EXISTS idx_medicines_source ON medicines(data_source_id, source_ref);

CREATE TABLE IF NOT EXISTS batches (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  medicine_id     INTEGER NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  batch_number    TEXT NOT NULL,
  normalized_batch TEXT NOT NULL,
  manufactured_on TEXT,
  expires_on      TEXT,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','recalled','archived')),
  notes           TEXT,
  data_source_id  INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
  source_url      TEXT,
  retrieved_at    TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_batches_norm ON batches(normalized_batch);
CREATE INDEX IF NOT EXISTS idx_batches_med ON batches(medicine_id);

CREATE TABLE IF NOT EXISTS regulatory_alerts (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  title            TEXT NOT NULL,
  alert_type       TEXT NOT NULL CHECK (alert_type IN ('recall','quality_defect','counterfeit_warning','regulatory_notice','batch_warning','manufacturer_notice')),
  medicine_id      INTEGER REFERENCES medicines(id) ON DELETE SET NULL,
  medicine_name    TEXT NOT NULL,
  batch_number     TEXT,
  manufacturer_id  INTEGER REFERENCES manufacturers(id) ON DELETE SET NULL,
  manufacturer_name TEXT,
  authority        TEXT NOT NULL,
  publication_date TEXT,
  -- product | batch | manufacturer | unknown. Describes what the notice covers.
  scope            TEXT NOT NULL DEFAULT 'unknown',
  severity         TEXT NOT NULL CHECK (severity IN ('low','medium','high','critical')),
  source_url       TEXT,
  data_source_id   INTEGER REFERENCES data_sources(id) ON DELETE SET NULL,
  external_ref     TEXT,
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','archived')),
  verification_level TEXT NOT NULL CHECK (verification_level IN ('official_source','admin_entered','simulated')),
  summary          TEXT NOT NULL DEFAULT '',
  -- When EvideX retrieved the record from its source (distinct from publication).
  retrieved_at     TEXT,
  last_checked_at  TEXT,
  created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_alerts_status ON regulatory_alerts(status, publication_date);
CREATE INDEX IF NOT EXISTS idx_alerts_medicine ON regulatory_alerts(medicine_id);
CREATE INDEX IF NOT EXISTS idx_alerts_ref ON regulatory_alerts(data_source_id, external_ref);

-- ── Verification and reporting ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS verification_requests (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id           TEXT NOT NULL UNIQUE,
  user_id             INTEGER REFERENCES users(id) ON DELETE SET NULL,
  input_json          TEXT NOT NULL,
  classification      TEXT NOT NULL CHECK (classification IN ('official_alert','potential_concern','no_alert_found','unverified_reference','insufficient_information')),
  -- Categorical evidence strength. Legacy rows keep 'legacy'; no numeric confidence is surfaced.
  evidence_level      TEXT NOT NULL DEFAULT 'legacy',
  engine_version      TEXT NOT NULL DEFAULT 'legacy',
  result_json         TEXT NOT NULL DEFAULT '{}',
  confidence          INTEGER NOT NULL DEFAULT 0,
  match_score         INTEGER NOT NULL DEFAULT 0,
  matched_medicine_id INTEGER REFERENCES medicines(id) ON DELETE SET NULL,
  matched_batch_id    INTEGER REFERENCES batches(id) ON DELETE SET NULL,
  matched_name        TEXT,
  summary             TEXT NOT NULL DEFAULT '',
  limitations         TEXT NOT NULL DEFAULT '',
  source_summary_json TEXT NOT NULL DEFAULT '[]',
  duration_ms         INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_verifications_user ON verification_requests(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_verifications_class ON verification_requests(classification, created_at);
CREATE INDEX IF NOT EXISTS idx_verifications_created ON verification_requests(created_at);

-- Explicit, reversible annotations for historical records whose stored metadata
-- was later found to be misleading. Source evidence is never rewritten here.
CREATE TABLE IF NOT EXISTS verification_annotations (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id     INTEGER NOT NULL REFERENCES verification_requests(id) ON DELETE CASCADE,
  code           TEXT NOT NULL,
  previous_value TEXT,
  note           TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  reverted_at    TEXT,
  UNIQUE(request_id, code)
);
CREATE INDEX IF NOT EXISTS idx_vannotations_request ON verification_annotations(request_id);

-- One-time data migrations. Keeping this ledger makes annotations reversible
-- without silently reapplying them on every boot.
CREATE TABLE IF NOT EXISTS app_migrations (
  key        TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS verification_findings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id  INTEGER NOT NULL REFERENCES verification_requests(id) ON DELETE CASCADE,
  field       TEXT NOT NULL,
  label       TEXT NOT NULL,
  submitted   TEXT,
  matched     TEXT,
  status      TEXT NOT NULL CHECK (status IN ('match','partial','conflict','missing','not_provided','unknown')),
  severity    TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','notice','warning','critical')),
  explanation TEXT NOT NULL DEFAULT '',
  source      TEXT
);
CREATE INDEX IF NOT EXISTS idx_findings_request ON verification_findings(request_id);

CREATE TABLE IF NOT EXISTS verification_sources (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id   INTEGER NOT NULL REFERENCES verification_requests(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  kind         TEXT NOT NULL,
  url          TEXT,
  reference    TEXT,
  retrieved_at TEXT,
  note         TEXT
);
CREATE INDEX IF NOT EXISTS idx_vsources_request ON verification_sources(request_id);

CREATE TABLE IF NOT EXISTS ocr_scans (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  filename         TEXT NOT NULL,
  mime_type        TEXT NOT NULL,
  size_bytes       INTEGER NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('processed','failed')),
  confidence       INTEGER NOT NULL DEFAULT 0,
  raw_text         TEXT NOT NULL DEFAULT '',
  fields_json      TEXT NOT NULL DEFAULT '{}',
  field_confidence_json TEXT NOT NULL DEFAULT '{}',
  engine           TEXT NOT NULL DEFAULT 'tesseract.js',
  duration_ms      INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ocr_user ON ocr_scans(user_id, created_at);

CREATE TABLE IF NOT EXISTS reports (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  report_number TEXT NOT NULL UNIQUE,
  request_id    INTEGER NOT NULL REFERENCES verification_requests(id) ON DELETE CASCADE,
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title         TEXT NOT NULL,
  generated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reports_request ON reports(request_id);

-- ── Operations ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sync_jobs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id   INTEGER NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
  status      TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed','partial')),
  triggered_by TEXT NOT NULL DEFAULT 'scheduler',
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  started_at  TEXT,
  finished_at TEXT,
  records_seen    INTEGER NOT NULL DEFAULT 0,
  records_created INTEGER NOT NULL DEFAULT 0,
  records_updated INTEGER NOT NULL DEFAULT 0,
  records_skipped INTEGER NOT NULL DEFAULT 0,
  error       TEXT,
  log         TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_jobs_source ON sync_jobs(source_id, created_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_email TEXT,
  action      TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  ip          TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);

CREATE TABLE IF NOT EXISTS app_config (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  organisation TEXT,
  topic      TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','read')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ── Product views ───────────────────────────────────────────────────────────
CREATE VIEW IF NOT EXISTS v_dashboard_counts AS
SELECT
  (SELECT COUNT(*) FROM medicines WHERE status = 'active') AS medicines_active,
  (SELECT COUNT(*) FROM medicines WHERE status = 'active' AND record_type = 'official') AS medicines_official,
  (SELECT COUNT(*) FROM medicines WHERE status = 'active' AND record_type = 'simulated') AS medicines_simulated,
  (SELECT COUNT(*) FROM verification_requests) AS verifications_total,
  (SELECT COUNT(*) FROM regulatory_alerts WHERE status = 'active') AS alerts_active,
  (SELECT COUNT(*) FROM regulatory_alerts WHERE status = 'active' AND verification_level = 'official_source') AS alerts_official,
  (SELECT COUNT(*) FROM data_sources WHERE enabled = 1) AS sources_enabled;
