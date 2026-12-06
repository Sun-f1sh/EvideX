import crypto from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient } from "pg";
import { types as pgTypes } from "pg";
import { PERMISSIONS, ROLE_DEFINITIONS, ROLE_PERMISSIONS } from "./permissions";
import { POSTGRES_SCHEMA } from "./postgres-schema";
import { demoSeedingEnabled, seedReferenceData } from "./seed-data";

export type Param = string | number | null | bigint | Uint8Array | boolean | undefined;

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface Db {
  all<T = Record<string, unknown>>(sql: string, ...params: Param[]): Promise<T[]>;
  one<T = Record<string, unknown>>(sql: string, ...params: Param[]): Promise<T | undefined>;
  run(sql: string, ...params: Param[]): Promise<RunResult>;
}

interface QueryResultLike {
  rows: Array<Record<string, unknown>>;
  rowCount: number | null;
}

interface PoolLike {
  query(text: string, params?: unknown[]): Promise<QueryResultLike>;
  connect(): Promise<PoolClient>;
  end(): Promise<void>;
  on(event: "error", listener: (error: Error) => void): unknown;
}

export type DatabaseDriver = "pg" | "neon";

export interface DatabaseTarget {
  driver: DatabaseDriver;
  /** True when the hostname is a Neon pooler endpoint. */
  pooled: boolean;
  host: string;
  database: string;
  ssl: boolean;
}

/**
 * A configuration problem, distinct from a transient outage. Routes surface it
 * as an operational error and never as a simulated success.
 */
export class DatabaseConfigError extends Error {
  readonly code = "database_not_configured";

  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

type DbGlobal = {
  __evidexPg?: {
    pool: PoolLike | null;
    init: Promise<void> | null;
  };
};

const globalStore = globalThis as unknown as DbGlobal;
const txStore = new AsyncLocalStorage<PoolClient>();
const TX_TIMEOUT_MS = 15_000;
const LOCK_STATEMENT_TIMEOUT_MS = 15_000;
const CONNECT_ATTEMPTS = 2;
const QUERY_ATTEMPTS = 2;

/** Tables and views the application requires at runtime. */
export const EXPECTED_TABLES = [
  "roles",
  "permissions",
  "role_permissions",
  "users",
  "sessions",
  "auth_tokens",
  "manufacturers",
  "licences",
  "data_sources",
  "medicines",
  "batches",
  "regulatory_alerts",
  "verification_requests",
  "verification_annotations",
  "app_migrations",
  "verification_findings",
  "verification_sources",
  "ocr_scans",
  "reports",
  "sync_jobs",
  "audit_logs",
  "app_config",
  "contact_messages",
] as const;

export const EXPECTED_VIEWS = ["v_dashboard_counts"] as const;

/**
 * Schema changes are detected automatically: the marker stores a hash of the
 * embedded DDL, so editing db/schema.postgres.sql (and regenerating the
 * embedded copy) re-applies the idempotent schema on the next cold start.
 */
const SCHEMA_VERSION = crypto.createHash("sha256").update(POSTGRES_SCHEMA).digest("hex");
const SEED_VERSION = crypto
  .createHash("sha256")
  .update(
    JSON.stringify({
      ROLE_DEFINITIONS,
      PERMISSIONS,
      ROLE_PERMISSIONS,
      seed: seedReferenceData.toString(),
      // Enabling or disabling demonstration seeding must invalidate the marker,
      // otherwise an environment that bootstrapped with it off never seeds it.
      demo: demoSeedingEnabled(),
    })
  )
  .digest("hex")
  .slice(0, 32);

function state() {
  globalStore.__evidexPg ??= { pool: null, init: null };
  return globalStore.__evidexPg;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

export function connectionString(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new DatabaseConfigError(
      "DATABASE_URL is required. Use a Neon pooled PostgreSQL connection string (hostname ends in -pooler) or a local PostgreSQL URL. SQLite is not supported by the application runtime."
    );
  }
  if (/^(?:file:|sqlite:|sqlite3:)/i.test(url) || /\.db(?:$|[?#])/i.test(url)) {
    throw new DatabaseConfigError(
      "DATABASE_URL must be a PostgreSQL connection string. EvideX does not support SQLite at runtime; SQLITE_PATH is only used by the legacy backup and migration scripts."
    );
  }
  return url;
}

/**
 * Resolves the connection target without exposing credentials. Neon hosts use
 * the Neon serverless driver over WebSocket; everything else uses node-postgres.
 */
export function databaseTarget(): DatabaseTarget {
  const url = connectionString();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new DatabaseConfigError("DATABASE_URL is not a valid PostgreSQL connection string.");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new DatabaseConfigError("DATABASE_URL must start with postgres:// or postgresql://.");
  }

  const requested = (process.env.DATABASE_DRIVER ?? "").trim().toLowerCase();
  if (requested && requested !== "pg" && requested !== "neon") {
    throw new DatabaseConfigError('DATABASE_DRIVER must be "pg" or "neon" when set.');
  }

  const neonHost = parsed.hostname.endsWith(".neon.tech");
  const driver: DatabaseDriver = requested === "neon" || (!requested && neonHost) ? "neon" : "pg";
  const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
  const ssl = driver === "pg" && !isLocalHost(parsed.hostname) && sslMode !== "disable";

  return {
    driver,
    pooled: parsed.hostname.includes("-pooler"),
    host: parsed.hostname,
    database: parsed.pathname.replace(/^\//, "") || "postgres",
    ssl,
  };
}

/** Validates configuration without opening a connection. */
export function assertDatabaseConfigured(): DatabaseTarget {
  return databaseTarget();
}

/** Convert node-postgres result rows to the binding shape used by the app. */
function bind(params: Param[]): unknown[] {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    return value;
  });
}

/**
 * Placeholder and dialect adapter for audited legacy SQL. The application's SQL
 * was written for SQLite; these substitutions are intentionally small and
 * covered by tests. Anything unsupported is left for TypeScript/build review.
 */
export function translateSql(sql: string): string {
  let text = sql;
  text = text.replace(/datetime\('now',\s*\?\)/gi, "to_char(now() AT TIME ZONE 'UTC' + (? )::interval,'YYYY-MM-DD HH24:MI:SS')");
  text = text.replace(/datetime\('now',\s*'([+-]?\d+) (days?|hours?|minutes?)'\)/gi, "to_char(now() AT TIME ZONE 'UTC' + interval '$1 $2','YYYY-MM-DD HH24:MI:SS')");
  text = text.replace(/datetime\('now'\)/gi, "to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')");
  text = text.replace(/\bdate\(([^()]+)\)/gi, "($1)::date");
  text = text.replace(/\bjson_extract\(([^,]+),\s*'\$\.([^']+)'\)/gi, "($1::jsonb ->> '$2')");
  text = text.replace(/\bstrftime\('%w',\s*([^)]+)\)/gi, "EXTRACT(DOW FROM ($1)::timestamp)::int");
  text = text.replace(/\bCOLLATE NOCASE\b/gi, "");
  text = text.replace(/\s+LIKE\s+/gi, " ILIKE ");
  // PostgreSQL folds unquoted identifiers to lower case. The application (and
  // SQLite) expects camelCase result aliases such as sourceKind; quote them.
  text = text.replace(/\bAS\s+([a-z][A-Za-z0-9_]*)/g, (match, name: string) =>
    /[A-Z]/.test(name) ? `AS "${name}"` : match
  );

  // Convert `?` placeholders outside quoted literals to PostgreSQL $n.
  let output = "";
  let index = 1;
  let single = false;
  let double = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "'" && !double) {
      if (single && text[i + 1] === "'") {
        output += "''";
        i += 1;
        continue;
      }
      single = !single;
      output += char;
      continue;
    }
    if (char === '"' && !single) {
      double = !double;
      output += char;
      continue;
    }
    if (char === "?" && !single && !double) {
      output += `$${index}`;
      index += 1;
      continue;
    }
    output += char;
  }
  return output;
}

const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "57P01",
  "57P02",
  "57P03",
  "53300",
]);

const FATAL_CONNECTION_CODES = new Set(["ECONNRESET", "08006", "57P01", "57P02"]);

export function isTransientDatabaseError(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code ?? "");
  if (TRANSIENT_CODES.has(code)) return true;
  const message = String((error as Error)?.message ?? "");
  return /connection terminated|connection closed|connection lost|socket hang up|timeout exceeded when trying to connect|terminating connection|fetch failed|websocket (?:error|closed)/i.test(
    message
  );
}

function isFatalConnectionError(error: unknown): boolean {
  const code = String((error as { code?: unknown })?.code ?? "");
  return FATAL_CONNECTION_CODES.has(code) || /connection terminated unexpectedly|terminating connection/i.test(String((error as Error)?.message ?? ""));
}

/** Drops the cached pool so the next query opens a fresh connection. */
function invalidatePool(reason: string): void {
  const current = state();
  const previous = current.pool;
  current.pool = null;
  if (!previous) return;
  console.warn(`[evidex][db] recycling connection pool (${reason})`);
  void previous.end().catch(() => undefined);
}

function poolErrorLabel(error: unknown): string {
  const code = String((error as { code?: unknown })?.code ?? "");
  return /^[A-Z0-9]{5,10}$/.test(code) ? code : "connection_error";
}

async function createPool(target: DatabaseTarget): Promise<PoolLike> {
  const url = connectionString();
  const types = {
    getTypeParser(oid: number, format?: "text" | "binary") {
      // COUNT/SUM return int8; the UI and domain expect safe JS numbers.
      if (oid === 20) return (value: string) => Number(value);
      return pgTypes.getTypeParser(oid, format);
    },
  };
  const shared = {
    connectionString: url,
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: true,
    types,
  };

  if (target.driver === "pg") {
    const { Pool } = await import("pg");
    const pool = new Pool({
      ...shared,
      ssl: target.ssl
        ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "0" }
        : undefined,
    });
    pool.on("error", (error: Error) => {
      console.error(`[evidex][db] idle pool error code=${poolErrorLabel(error)}`);
      invalidatePool(poolErrorLabel(error));
    });
    return pool as unknown as PoolLike;
  }

  const { Pool, neonConfig } = await import("@neondatabase/serverless");
  if (typeof WebSocket === "undefined") {
    const ws = await import("ws");
    neonConfig.webSocketConstructor = (ws.default ?? ws) as unknown as typeof WebSocket;
  }
  // The Neon serverless driver negotiates TLS on its WebSocket connection; a
  // separate ssl option is neither needed nor accepted.
  const pool = new Pool(shared);
  pool.on("error", (error: Error) => {
    console.error(`[evidex][db] neon pool error code=${poolErrorLabel(error)}`);
    invalidatePool(poolErrorLabel(error));
  });
  return pool as unknown as PoolLike;
}

async function pool(): Promise<PoolLike> {
  const current = state();
  if (current.pool) return current.pool;
  current.pool = await createPool(databaseTarget());
  return current.pool;
}

async function queryRaw(sql: string, params: Param[] = [], options: { retry: boolean }): Promise<QueryResultLike> {
  const text = translateSql(sql);
  const values = bind(params);
  const client = txStore.getStore();
  if (client) return (await client.query(text, values)) as unknown as QueryResultLike;

  const attempts = options.retry ? QUERY_ATTEMPTS : 1;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return (await (await pool()).query(text, values)) as unknown as QueryResultLike;
    } catch (error) {
      if (isFatalConnectionError(error)) invalidatePool(poolErrorLabel(error));
      if (attempt >= attempts || !isTransientDatabaseError(error)) throw error;
      await sleep(150 * attempt);
    }
  }
}

const dbApi: Db = {
  async all<T>(sql: string, ...params: Param[]): Promise<T[]> {
    const result = await queryRaw(sql, params, { retry: true });
    return result.rows as T[];
  },
  async one<T>(sql: string, ...params: Param[]): Promise<T | undefined> {
    const result = await queryRaw(sql, params, { retry: true });
    return result.rows[0] as T | undefined;
  },
  async run(sql: string, ...params: Param[]): Promise<RunResult> {
    let statement = sql.trim();
    const target = statement.match(/^INSERT\s+INTO\s+([a-z_]+)/i)?.[1]?.toLowerCase() ?? "";
    const tablesWithoutId = new Set(["roles", "permissions", "role_permissions", "sessions", "app_config", "app_migrations"]);
    if (/^INSERT\b/i.test(statement) && !/\bRETURNING\b/i.test(statement) && !tablesWithoutId.has(target)) {
      statement = `${statement} RETURNING id`;
    }
    // Writes are never retried automatically: a connection can fail after the
    // server committed, and a silent retry could duplicate a record.
    const result = await queryRaw(statement, params, { retry: false });
    const inserted = result.rows[0]?.id;
    return {
      changes: Number(result.rowCount ?? result.rows.length),
      lastInsertRowid: inserted === undefined || inserted === null ? 0 : Number(inserted),
    };
  },
};

async function annotateCandidateMetadata(client: PoolClient): Promise<void> {
  const migrationKey = "2026-12-05-historical-candidate-metadata-annotation";
  const applied = await client.query("SELECT key FROM app_migrations WHERE key = $1", [migrationKey]);
  if (!applied.rows.length) {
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
    let changed = 0;
    for (const [publicId, matchedName] of records) {
      const result = await client.query(
        `INSERT INTO verification_annotations (request_id, code, previous_value, note)
         SELECT id, $1, matched_name, $2 FROM verification_requests
          WHERE public_id = $3 AND matched_name = $4
            AND (result_json::jsonb -> 'alerts' -> 0 ->> 'externalRef') = 'D-0449-2024'
         ON CONFLICT (request_id, code) DO NOTHING`,
        [code, note, publicId, matchedName]
      );
      changed += result.rowCount ?? 0;
    }
    if (changed > 0) {
      await client.query("INSERT INTO app_migrations (key) VALUES ($1) ON CONFLICT DO NOTHING", [migrationKey]);
    }
  }

  const collateralKey = "2026-12-05-collateral-candidate-metadata-annotation";
  const collateral = await client.query("SELECT key FROM app_migrations WHERE key = $1", [collateralKey]);
  if (!collateral.rows.length) {
    const code = "historical_candidate_metadata_defect_v1";
    const note =
      "Audit note: the stored matched candidate was selected by a pre-fix candidate gate and was not used as evidence. " +
      "No official alert was applied to this record. The candidate id and name are retained unchanged for auditability and " +
      "must not be read as confirmed product identity.";
    const records: Array<[string, string]> = [
      ["EVX-62405734", "DNA Pancreas Formula"],
      ["EVX-263D5F97", "Equate Honey Lemon Cough Drops"],
    ];
    let changed = 0;
    for (const [publicId, matchedName] of records) {
      const result = await client.query(
        `INSERT INTO verification_annotations (request_id, code, previous_value, note)
         SELECT id, $1, matched_name, $2 FROM verification_requests
          WHERE public_id = $3 AND matched_name = $4
            AND COALESCE(jsonb_array_length(result_json::jsonb -> 'alerts'), 0) = 0
         ON CONFLICT (request_id, code) DO NOTHING`,
        [code, note, publicId, matchedName]
      );
      changed += result.rowCount ?? 0;
    }
    if (changed > 0) {
      await client.query("INSERT INTO app_migrations (key) VALUES ($1) ON CONFLICT DO NOTHING", [collateralKey]);
    }
  }
}

async function readMarkers(client: PoolClient): Promise<Map<string, string>> {
  const markers = new Map<string, string>();
  const present = await client.query("SELECT to_regclass('public.app_config') IS NOT NULL AS present");
  if (!present.rows[0]?.present) return markers;
  const rows = await client.query("SELECT key, value_json FROM app_config WHERE key IN ('schema.version','seed.version')");
  for (const row of rows.rows as Array<{ key: string; value_json: string }>) {
    try {
      markers.set(row.key, JSON.parse(row.value_json) as string);
    } catch {
      markers.set(row.key, String(row.value_json));
    }
  }
  return markers;
}

async function writeMarker(client: PoolClient, key: string, value: string): Promise<void> {
  await client.query(
    `INSERT INTO app_config (key, value_json, updated_at) VALUES ($1, $2, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value)]
  );
}

async function seedIdentityAndReferenceData(client: PoolClient): Promise<void> {
  await txStore.run(client, async () => {
    for (const role of ROLE_DEFINITIONS) {
      await dbApi.run(
        `INSERT INTO roles (key, name, rank, description) VALUES (?, ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET name = excluded.name, rank = excluded.rank, description = excluded.description`,
        role.key,
        role.name,
        role.rank,
        role.description
      );
    }
    for (const permission of PERMISSIONS) {
      await dbApi.run(
        `INSERT INTO permissions (key, description) VALUES (?, ?)
         ON CONFLICT (key) DO UPDATE SET description = excluded.description`,
        permission.key,
        permission.description
      );
    }
    const roleRows = await dbApi.all<{ id: number; key: string }>("SELECT id, key FROM roles");
    const permissionRows = await dbApi.all<{ id: number; key: string }>("SELECT id, key FROM permissions");
    const roleIds = new Map(roleRows.map((row) => [row.key, row.id]));
    const permissionIds = new Map(permissionRows.map((row) => [row.key, row.id]));
    for (const [roleKey, permissions] of Object.entries(ROLE_PERMISSIONS)) {
      const roleId = roleIds.get(roleKey);
      if (!roleId) throw new Error(`Missing role ${roleKey}`);
      await dbApi.run("DELETE FROM role_permissions WHERE role_id = ?", roleId);
      for (const permission of permissions) {
        const permissionId = permissionIds.get(permission);
        if (!permissionId) throw new Error(`Missing permission ${permission}`);
        await dbApi.run(
          "INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
          roleId,
          permissionId
        );
      }
    }
    await seedReferenceData(dbApi);
  });
}

async function bootstrap(): Promise<void> {
  const client = await (await pool()).connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["evidex-bootstrap"]);
    const markers = await readMarkers(client);
    await client.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS supabase_user_id UUID");
    await client.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_supabase_user_id ON users(supabase_user_id) WHERE supabase_user_id IS NOT NULL");
    if (markers.get("schema.version") !== SCHEMA_VERSION) {
      await client.query(POSTGRES_SCHEMA);
      await writeMarker(client, "schema.version", SCHEMA_VERSION);
    }
    await annotateCandidateMetadata(client);
    if (markers.get("seed.version") !== SEED_VERSION) {
      await seedIdentityAndReferenceData(client);
      await writeMarker(client, "seed.version", SEED_VERSION);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (isFatalConnectionError(error)) invalidatePool(poolErrorLabel(error));
    throw error;
  } finally {
    try {
      client.release();
    } catch {
      // the pool may already have been recycled
    }
  }
}

async function bootstrapWithRetry(): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await bootstrap();
      return;
    } catch (error) {
      if (attempt >= CONNECT_ATTEMPTS || !isTransientDatabaseError(error)) throw error;
      await sleep(250 * attempt);
    }
  }
}

export async function getDb(): Promise<void> {
  const current = state();
  if (!current.init) {
    current.init = bootstrapWithRetry().catch((error) => {
      current.init = null;
      throw error;
    });
  }
  await current.init;
}

export async function all<T = Record<string, unknown>>(sql: string, ...params: Param[]): Promise<T[]> {
  await getDb();
  return dbApi.all<T>(sql, ...params);
}

export async function one<T = Record<string, unknown>>(sql: string, ...params: Param[]): Promise<T | undefined> {
  await getDb();
  return dbApi.one<T>(sql, ...params);
}

export async function run(sql: string, ...params: Param[]): Promise<RunResult> {
  await getDb();
  return dbApi.run(sql, ...params);
}

export async function transaction<T>(work: () => Promise<T>): Promise<T> {
  await getDb();
  const client = await (await pool()).connect();
  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL statement_timeout = ${TX_TIMEOUT_MS}`);
    const result = await txStore.run(client as unknown as PoolClient, work);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (isFatalConnectionError(error)) invalidatePool(poolErrorLabel(error));
    throw error;
  } finally {
    try {
      client.release();
    } catch {
      // the pool may already have been recycled
    }
  }
}

/**
 * Acquires a transaction-scoped advisory lock on one dedicated client and runs
 * the protected work inside that same transaction.
 *
 * Session-level advisory locks (`pg_advisory_lock` / `pg_try_advisory_lock`)
 * are unsafe behind a transaction-pooling proxy such as PgBouncer or the Neon
 * pooler: the lock is attached to a server backend that is handed to another
 * client when the transaction ends, while the unlocking call can be routed to a
 * different backend. A lock can then leak on a backend the application no
 * longer owns. `pg_try_advisory_xact_lock` is bound to the transaction, so it
 * is acquired and released by the server on COMMIT, ROLLBACK or a dropped
 * connection, and the work must run on the same client to keep that binding.
 *
 * Exported so the locking behaviour can be tested with a fake client; callers
 * use `withAdvisoryLock`.
 */
export async function withAdvisoryLockOnClient<T>(
  client: PoolClient,
  key: string,
  work: () => Promise<T>
): Promise<{ locked: boolean; result?: T }> {
  await client.query("BEGIN");
  try {
    await client.query(`SET LOCAL statement_timeout = ${LOCK_STATEMENT_TIMEOUT_MS}`);
    const acquired = await client.query("SELECT pg_try_advisory_xact_lock(hashtext($1)) AS locked", [key]);
    if (!acquired.rows[0]?.locked) {
      await client.query("ROLLBACK");
      return { locked: false };
    }
    // All queries issued by the work run on the locked client, so the lock is
    // held for the whole operation and released by the server at COMMIT.
    const result = await txStore.run(client, work);
    await client.query("COMMIT");
    return { locked: true, result };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if (isFatalConnectionError(error)) invalidatePool(poolErrorLabel(error));
    throw error;
  }
}

/**
 * Cross-instance advisory lock for scheduled synchronisation. The callback runs
 * on the locked connection so the lock cannot be released before the work ends
 * and no session-level lock is left behind on a pooled backend.
 */
export async function withAdvisoryLock<T>(
  key: string,
  work: () => Promise<T>
): Promise<{ locked: boolean; result?: T }> {
  await getDb();
  const client = await (await pool()).connect();
  try {
    return await withAdvisoryLockOnClient(client, key, work);
  } finally {
    try {
      client.release();
    } catch {
      // the pool may already have been recycled
    }
  }
}

export async function roleIdByKey(key: string): Promise<number> {
  const row = await one<{ id: number }>("SELECT id FROM roles WHERE key = ?", key);
  if (!row) throw new Error(`Unknown role ${key}`);
  return row.id;
}

export async function getConfig<T>(key: string, fallback: T): Promise<T> {
  const row = await one<{ value_json: string }>("SELECT value_json FROM app_config WHERE key = ?", key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export async function setConfig(key: string, value: unknown, userId?: number | null): Promise<void> {
  await run(
    `INSERT INTO app_config (key, value_json, updated_at, updated_by) VALUES (?, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'), ?)
     ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    key,
    JSON.stringify(value),
    userId ?? null
  );
}

export async function recordCount(table: "medicines" | "batches" | "regulatory_alerts" | "users"): Promise<number> {
  const allowed = new Set(["medicines", "batches", "regulatory_alerts", "users"]);
  if (!allowed.has(table)) throw new Error("Unsupported table");
  const row = await one<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`);
  return Number(row?.count ?? 0);
}

export async function databaseInfo(): Promise<{
  engine: string;
  version: string;
  sizeBytes: number;
  activeConnections: number;
}> {
  const row = await one<{ version: string; size: number; active: number }>(
    `SELECT version() AS version,
            pg_database_size(current_database())::bigint AS size,
            (SELECT COUNT(*) FROM pg_stat_activity WHERE datname = current_database())::int AS active`
  );
  return {
    engine: "postgresql",
    version: row?.version ?? "unknown",
    sizeBytes: Number(row?.size ?? 0),
    activeConnections: Number(row?.active ?? 0),
  };
}

export interface DatabaseHealth {
  ok: boolean;
  driver: DatabaseDriver | "unknown";
  pooled: boolean;
  latencyMs: number;
  serverVersion: string | null;
  database: string | null;
  expectedTables: number;
  missingTables: string[];
  missingViews: string[];
  migrations: number | null;
  activeConnections: number | null;
  errorCode?: string;
}

function safeErrorCode(error: unknown): string {
  const code = String((error as { code?: unknown })?.code ?? "");
  return /^[A-Z0-9]{5,10}$/.test(code) ? code : "database_error";
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Startup and health-check probe. Verifies configuration, connectivity, the
 * required schema and the migration ledger, and reports only non-secret
 * diagnostics.
 */
export async function databaseHealthCheck(options?: { timeoutMs?: number }): Promise<DatabaseHealth> {
  const started = Date.now();
  const base: DatabaseHealth = {
    ok: false,
    driver: "unknown",
    pooled: false,
    latencyMs: 0,
    serverVersion: null,
    database: null,
    expectedTables: EXPECTED_TABLES.length,
    missingTables: [],
    missingViews: [],
    migrations: null,
    activeConnections: null,
  };

  let target: DatabaseTarget;
  try {
    target = databaseTarget();
  } catch (error) {
    return {
      ...base,
      latencyMs: Date.now() - started,
      errorCode: error instanceof DatabaseConfigError ? error.code : safeErrorCode(error),
    };
  }

  const timeoutMs = options?.timeoutMs ?? 15_000;
  try {
    await withTimeout(getDb(), timeoutMs, "database bootstrap");
    const version = await withTimeout(
      one<{ version: string; database: string; active: number }>(
        `SELECT current_setting('server_version') AS version,
                current_database() AS database,
                (SELECT COUNT(*) FROM pg_stat_activity WHERE datname = current_database())::int AS active`
      ),
      timeoutMs,
      "database probe"
    );
    const missing = await withTimeout(
      all<{ name: string }>(
        "SELECT name FROM unnest(string_to_array(?, ',')) AS name WHERE to_regclass('public.' || name) IS NULL",
        EXPECTED_TABLES.join(",")
      ),
      timeoutMs,
      "table check"
    );
    const missingViews = await withTimeout(
      all<{ name: string }>(
        "SELECT name FROM unnest(string_to_array(?, ',')) AS name WHERE to_regclass('public.' || name) IS NULL",
        EXPECTED_VIEWS.join(",")
      ),
      timeoutMs,
      "view check"
    );
    const migrations = await withTimeout(
      one<{ count: number }>("SELECT COUNT(*) AS count FROM app_migrations"),
      timeoutMs,
      "migration check"
    );

    const missingTables = missing.map((row) => row.name);
    return {
      ...base,
      ok: missingTables.length === 0 && missingViews.length === 0,
      driver: target.driver,
      pooled: target.pooled,
      latencyMs: Date.now() - started,
      serverVersion: version?.version ?? null,
      database: version?.database ?? target.database,
      missingTables,
      missingViews: missingViews.map((row) => row.name),
      migrations: Number(migrations?.count ?? 0),
      activeConnections: Number(version?.active ?? 0),
    };
  } catch (error) {
    return {
      ...base,
      driver: target.driver,
      pooled: target.pooled,
      latencyMs: Date.now() - started,
      errorCode: safeErrorCode(error),
    };
  }
}

/** Used by tests and graceful shutdown. */
export async function closeDb(): Promise<void> {
  const current = state();
  if (current.pool) await current.pool.end().catch(() => undefined);
  current.pool = null;
  current.init = null;
}

export const db: Db = dbApi;
