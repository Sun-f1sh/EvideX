import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PERMISSIONS, ROLE_DEFINITIONS, ROLE_PERMISSIONS } from "./permissions";
import { seedReferenceData } from "./seed-data";

export type Db = DatabaseSync;

type DbGlobal = { __evidexDb?: { db: Db; file: string } };
const globalStore = globalThis as unknown as DbGlobal;

export function databaseFile(): string {
  return process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "evidex.db");
}

function bootstrap(db: Db) {
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");

  const schemaPath = path.join(process.cwd(), "db", "schema.sql");
  db.exec(readFileSync(schemaPath, "utf8"));

  migrateEvidenceColumns(db);
  annotateCandidateMetadataDefect(db);
  annotateCollateralCandidateMetadata(db);

  const roleStatement = db.prepare(
    `INSERT INTO roles (key, name, rank, description) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET name = excluded.name, rank = excluded.rank, description = excluded.description`
  );
  for (const role of ROLE_DEFINITIONS) {
    roleStatement.run(role.key, role.name, role.rank, role.description);
  }

  const permissionStatement = db.prepare(
    `INSERT INTO permissions (key, description) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET description = excluded.description`
  );
  for (const permission of PERMISSIONS) {
    permissionStatement.run(permission.key, permission.description);
  }

  const roleId = (key: string): number => {
    const row = db.prepare("SELECT id FROM roles WHERE key = ?").get(key) as { id: number } | undefined;
    if (!row) throw new Error(`Missing role ${key}`);
    return row.id;
  };
  const permissionId = (key: string): number => {
    const row = db.prepare("SELECT id FROM permissions WHERE key = ?").get(key) as { id: number } | undefined;
    if (!row) throw new Error(`Missing permission ${key}`);
    return row.id;
  };

  for (const [roleKey, permissions] of Object.entries(ROLE_PERMISSIONS)) {
    const id = roleId(roleKey);
    db.prepare("DELETE FROM role_permissions WHERE role_id = ?").run(id);
    const insert = db.prepare("INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)");
    for (const permission of permissions) insert.run(id, permissionId(permission));
  }

  seedReferenceData(db);
}

/**
 * One-time, reversible annotation for four historical verification records whose
 * stored matched candidate came from the pre-fix candidate gate. The candidate
 * was never the source of the applied FDA alert and is retained unchanged for
 * auditability. Reverting: delete these annotation rows and the app_migrations
 * key; see docs/production-readiness-audit.md.
 */
function annotateCandidateMetadataDefect(db: Db): void {
  const migrationKey = "2026-12-05-historical-candidate-metadata-annotation";
  const applied = db.prepare("SELECT key FROM app_migrations WHERE key = ?").get(migrationKey);
  if (applied) return;

  const code = "historical_candidate_metadata_defect_v1";
  const note =
    "Audit note: the stored matched candidate was selected by a pre-fix candidate gate and was not used as evidence. " +
    "The applied official alert D-0449-2024 is an independent FDA enforcement record with an exact product-name match. " +
    "The candidate id and name are retained unchanged for auditability and must not be read as confirmed product identity.";
  const records: Array<[string, string]> = [
    ["EVX-14C634B9", "DNA Pancreas Formula"],
    ["EVX-C5ED535B", "Equate Honey Lemon Cough Drops"],
    ["EVX-52AE1C9A", "DNA Pancreas Formula"],
    ["EVX-B079B33D", "Equate Honey Lemon Cough Drops"],
  ];

  db.exec("BEGIN IMMEDIATE");
  try {
    const insert = db.prepare(
      `INSERT OR IGNORE INTO verification_annotations (request_id, code, previous_value, note)
       SELECT id, ?, matched_name, ? FROM verification_requests
        WHERE public_id = ? AND matched_name = ?
          AND json_extract(result_json, '$.alerts[0].externalRef') = 'D-0449-2024'`
    );
    let changed = 0;
    for (const [publicId, matchedName] of records) {
      changed += Number(insert.run(code, note, publicId, matchedName).changes);
    }
    if (changed > 0) {
      db.prepare("INSERT OR IGNORE INTO app_migrations (key) VALUES (?)").run(migrationKey);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/**
 * The same pre-fix candidate gate also affected two audit rows that applied no
 * alert (#13, #14). They receive the same reversible annotation with an accurate
 * note. Kept separate so each migration can be reverted independently.
 */
function annotateCollateralCandidateMetadata(db: Db): void {
  const migrationKey = "2026-12-05-collateral-candidate-metadata-annotation";
  if (db.prepare("SELECT key FROM app_migrations WHERE key = ?").get(migrationKey)) return;
  const code = "historical_candidate_metadata_defect_v1";
  const note =
    "Audit note: the stored matched candidate was selected by a pre-fix candidate gate and was not used as evidence. " +
    "No official alert was applied to this record. The candidate id and name are retained unchanged for auditability and " +
    "must not be read as confirmed product identity.";
  const records: Array<[string, string]> = [
    ["EVX-62405734", "DNA Pancreas Formula"],
    ["EVX-263D5F97", "Equate Honey Lemon Cough Drops"],
  ];
  db.exec("BEGIN IMMEDIATE");
  try {
    const insert = db.prepare(
      `INSERT OR IGNORE INTO verification_annotations (request_id, code, previous_value, note)
       SELECT id, ?, matched_name, ? FROM verification_requests
        WHERE public_id = ? AND matched_name = ?
          AND COALESCE(json_array_length(json_extract(result_json, '$.alerts')), 0) = 0`
    );
    let changed = 0;
    for (const [publicId, matchedName] of records) {
      changed += Number(insert.run(code, note, publicId, matchedName).changes);
    }
    if (changed > 0) db.prepare("INSERT OR IGNORE INTO app_migrations (key) VALUES (?)").run(migrationKey);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/**
 * Additive, idempotent migrations for the evidence schema.
 * Existing rows are preserved; older verification rows are marked 'legacy' so the
 * interface can distinguish them from results produced by the evidence engine.
 */
function migrateEvidenceColumns(db: Db): void {
  const columns = (table: string): Set<string> => {
    const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    return new Set(rows.map((row) => row.name));
  };
  const add = (table: string, column: string, definition: string): void => {
    if (!columns(table).has(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };

  add("data_sources", "evidence_category", "TEXT");
  add("regulatory_alerts", "scope", "TEXT NOT NULL DEFAULT 'unknown'");
  add("regulatory_alerts", "retrieved_at", "TEXT");
  add("verification_requests", "evidence_level", "TEXT NOT NULL DEFAULT 'legacy'");
  add("verification_requests", "engine_version", "TEXT NOT NULL DEFAULT 'legacy'");
  add("verification_requests", "result_json", "TEXT NOT NULL DEFAULT '{}'");

  // Derived evidence metadata only. No source record is deleted or reclassified here.
  db.exec(`
    UPDATE data_sources SET evidence_category = CASE key
      WHEN 'fda-openfda-enforcement' THEN 'enforcement'
      WHEN 'fda-openfda-label' THEN 'label'
      WHEN 'nlm-rxnorm' THEN 'terminology'
      WHEN 'evidex-simulated' THEN 'simulated'
      ELSE 'none' END
    WHERE evidence_category IS NULL OR evidence_category = ''
  `);
  db.exec(`
    UPDATE regulatory_alerts SET scope = CASE
      WHEN batch_number IS NOT NULL AND trim(batch_number) != '' THEN 'batch'
      WHEN alert_type = 'manufacturer_notice' THEN 'manufacturer'
      ELSE 'unknown' END
    WHERE scope IS NULL OR scope = 'unknown'
  `);
  db.exec("UPDATE regulatory_alerts SET retrieved_at = COALESCE(retrieved_at, last_checked_at, created_at) WHERE retrieved_at IS NULL");
  db.exec("UPDATE verification_requests SET engine_version = 'legacy-evidence-v1' WHERE engine_version = 'legacy'");
}

export function getDb(): Db {
  if (globalStore.__evidexDb) return globalStore.__evidexDb.db;
  const file = databaseFile();
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  bootstrap(db);
  globalStore.__evidexDb = { db, file };
  return db;
}

type Param = string | number | null | bigint | Uint8Array | boolean | undefined;

function bind(params: Param[]): Array<string | number | null | bigint | Uint8Array> {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    return value;
  });
}

export function all<T = Record<string, unknown>>(sql: string, ...params: Param[]): T[] {
  return getDb().prepare(sql).all(...bind(params)) as T[];
}

export function one<T = Record<string, unknown>>(sql: string, ...params: Param[]): T | undefined {
  return getDb().prepare(sql).get(...bind(params)) as T | undefined;
}

export function run(sql: string, ...params: Param[]): { changes: number; lastInsertRowid: number } {
  const result = getDb().prepare(sql).run(...bind(params));
  return { changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) };
}

export function transaction<T>(work: () => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function roleIdByKey(key: string): number {
  const row = one<{ id: number }>("SELECT id FROM roles WHERE key = ?", key);
  if (!row) throw new Error(`Unknown role ${key}`);
  return row.id;
}

export function getConfig<T>(key: string, fallback: T): T {
  const row = one<{ value_json: string }>("SELECT value_json FROM app_config WHERE key = ?", key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export function setConfig(key: string, value: unknown, userId?: number | null): void {
  run(
    `INSERT INTO app_config (key, value_json, updated_at, updated_by) VALUES (?, ?, datetime('now'), ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now'), updated_by = excluded.updated_by`,
    key,
    JSON.stringify(value),
    userId ?? null
  );
}

export function recordCount(table: "medicines" | "batches" | "regulatory_alerts" | "users"): number {
  const row = one<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`);
  return Number(row?.count ?? 0);
}
