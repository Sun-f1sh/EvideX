#!/usr/bin/env node
/**
 * Moves the legacy SQLite dataset into PostgreSQL without deleting or modifying
 * the SQLite file.
 *
 *   DATABASE_URL=postgresql://... node scripts/migrate-sqlite-to-postgres.mjs --apply
 *
 * Default is a dry run. The script:
 *   1. creates a consistent SQLite backup with SQLite's online backup API;
 *   2. applies the idempotent PostgreSQL schema;
 *   3. inserts rows preserving primary keys and relationships;
 *   4. skips rows that already exist (safe to rerun);
 *   5. advances identity sequences and verifies counts and foreign keys.
 *
 * Options:
 *   --from=<path>   SQLite database (default SQLITE_PATH or ./data/evidex.db)
 *   --to=<url>      PostgreSQL URL (default DATABASE_URL)
 *   --apply         Perform the migration (otherwise dry run)
 *   --no-backup     Skip backup (not recommended; refused for --apply)
 */
import { DatabaseSync, backup } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const args = process.argv.slice(2);
const valueOf = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const apply = args.includes("--apply");
const skipBackup = args.includes("--no-backup");

const sqlitePath = path.resolve(valueOf("from") ?? process.env.SQLITE_PATH ?? path.join(process.cwd(), "data", "evidex.db"));
const databaseUrl = valueOf("to") ?? process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL (or --to=...) is required.");
  process.exit(1);
}
if (!existsSync(sqlitePath)) {
  console.error(`SQLite database not found at ${sqlitePath}`);
  process.exit(1);
}
if (apply && skipBackup) {
  console.error("Refusing --apply with --no-backup: a verified SQLite backup is required.");
  process.exit(1);
}

const TABLES = [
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
  "verification_findings",
  "verification_sources",
  "ocr_scans",
  "reports",
  "sync_jobs",
  "audit_logs",
  "app_config",
  "contact_messages",
  "app_migrations",
];

const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
sqlite.exec("PRAGMA foreign_keys = ON");

function tableColumns(table) {
  return sqlite
    .prepare(`PRAGMA table_info("${table}")`)
    .all()
    .map((column) => column.name);
}

function sourceCount(table) {
  return Number(sqlite.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get()?.count ?? 0);
}

async function backupDatabase() {
  const directory = path.join(path.dirname(sqlitePath), "backups");
  mkdirSync(directory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const destination = path.join(directory, `evidex-pre-postgres-${stamp}.db`);
  const handle = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    await backup(handle, destination);
  } finally {
    handle.close();
  }
  const verify = new DatabaseSync(destination, { readOnly: true });
  try {
    const integrity = verify.prepare("PRAGMA integrity_check").get();
    const foreignKeys = verify.prepare("PRAGMA foreign_key_check").all();
    if (integrity?.integrity_check !== "ok" || foreignKeys.length > 0) {
      throw new Error(`Backup verification failed at ${destination}`);
    }
  } finally {
    verify.close();
  }
  return { destination, bytes: statSync(destination).size };
}

function quote(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

async function insertTable(client, table) {
  const columns = tableColumns(table);
  if (!columns.length) return { table, source: 0, inserted: 0, skipped: 0 };
  const rows = sqlite.prepare(`SELECT * FROM "${table}"`).all();
  if (!rows.length) return { table, source: 0, inserted: 0, skipped: 0 };

  const columnSql = columns.map(quote).join(", ");
  const conflict = " ON CONFLICT DO NOTHING";
  let inserted = 0;
  const batchSize = Math.max(1, Math.floor(60000 / columns.length));
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const values = [];
    const tuples = batch.map((row, rowIndex) => {
      const placeholders = columns.map((column, columnIndex) => {
        values.push(row[column] === undefined ? null : row[column]);
        return `$${rowIndex * columns.length + columnIndex + 1}`;
      });
      return `(${placeholders.join(", ")})`;
    });
    const result = await client.query(
      `INSERT INTO ${quote(table)} (${columnSql}) VALUES ${tuples.join(", ")}${conflict}`,
      values
    );
    inserted += result.rowCount ?? 0;
  }
  return { table, source: rows.length, inserted, skipped: rows.length - inserted };
}

async function main() {
  const before = Object.fromEntries(TABLES.map((table) => [table, sourceCount(table)]));
  const totalRows = Object.values(before).reduce((sum, count) => sum + count, 0);

  if (!apply) {
    console.log(JSON.stringify({ mode: "dry-run", sqlitePath, totalRows, tables: before }, null, 2));
    console.log("No changes written. Re-run with --apply after taking the backup.");
    return;
  }

  const backupInfo = await backupDatabase();
  console.log(`SQLite backup: ${backupInfo.destination} (${Math.round(backupInfo.bytes / 1024)} KiB, integrity ok)`);

  const client = new pg.Client({
    connectionString: databaseUrl,
    ssl: /(?:localhost|127\.0\.0\.1|::1)/.test(databaseUrl) ? undefined : { rejectUnauthorized: true },
  });
  await client.connect();
  const results = [];
  try {
    await client.query("BEGIN");
    await client.query(readFileSync(path.join(process.cwd(), "db", "schema.postgres.sql"), "utf8"));

    for (const table of TABLES) {
      results.push(await insertTable(client, table));
    }

    for (const table of TABLES) {
      const identity = await client.query(
        "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'id'",
        [table]
      );
      if (!identity.rows.length) continue;
      const sequence = await client.query("SELECT pg_get_serial_sequence($1, 'id') AS sequence", [`public.${table}`]);
      const sequenceName = sequence.rows[0]?.sequence;
      if (!sequenceName) continue;
      const max = await client.query(`SELECT COALESCE(MAX(id), 0) + 1 AS next FROM ${quote(table)}`);
      await client.query("SELECT setval($1, $2, false)", [sequenceName, Number(max.rows[0]?.next ?? 1)]);
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }

  const verification = new pg.Client({
    connectionString: databaseUrl,
    ssl: /(?:localhost|127\.0\.0\.1|::1)/.test(databaseUrl) ? undefined : { rejectUnauthorized: true },
  });
  await verification.connect();
  try {
    const counts = {};
    for (const table of TABLES) {
      const row = await verification.query(`SELECT COUNT(*) AS count FROM ${quote(table)}`);
      counts[table] = Number(row.rows[0]?.count ?? 0);
    }

    const fkChecks = [
      ["batches -> medicines", "SELECT COUNT(*) AS count FROM batches b LEFT JOIN medicines m ON m.id = b.medicine_id WHERE m.id IS NULL"],
      ["alerts -> data_sources", "SELECT COUNT(*) AS count FROM regulatory_alerts a LEFT JOIN data_sources d ON d.id = a.data_source_id WHERE a.data_source_id IS NOT NULL AND d.id IS NULL"],
      ["verification_requests -> users", "SELECT COUNT(*) AS count FROM verification_requests v LEFT JOIN users u ON u.id = v.user_id WHERE v.user_id IS NOT NULL AND u.id IS NULL"],
      ["verification_findings -> requests", "SELECT COUNT(*) AS count FROM verification_findings f LEFT JOIN verification_requests v ON v.id = f.request_id WHERE v.id IS NULL"],
      ["verification_sources -> requests", "SELECT COUNT(*) AS count FROM verification_sources s LEFT JOIN verification_requests v ON v.id = s.request_id WHERE v.id IS NULL"],
      ["reports -> requests", "SELECT COUNT(*) AS count FROM reports r LEFT JOIN verification_requests v ON v.id = r.request_id WHERE v.id IS NULL"],
      ["annotations -> requests", "SELECT COUNT(*) AS count FROM verification_annotations a LEFT JOIN verification_requests v ON v.id = a.request_id WHERE v.id IS NULL"],
    ];
    const orphanCounts = {};
    for (const [label, sql] of fkChecks) {
      const row = await verification.query(sql);
      orphanCounts[label] = Number(row.rows[0]?.count ?? 0);
    }

    const mismatches = TABLES.filter((table) => (counts[table] ?? 0) < before[table]);
    console.log(
      JSON.stringify(
        {
          mode: "apply",
          backup: backupInfo.destination,
          sourceRows: totalRows,
          inserted: results.reduce((sum, result) => sum + result.inserted, 0),
          skippedExisting: results.reduce((sum, result) => sum + result.skipped, 0),
          counts,
          orphanCounts,
          mismatches,
          tables: results,
        },
        null,
        2
      )
    );
    if (mismatches.length || Object.values(orphanCounts).some((count) => count > 0)) {
      console.error("Migration verification failed; inspect the report above. The SQLite source was not changed.");
      process.exitCode = 1;
    }
  } finally {
    await verification.end();
    sqlite.close();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error.message);
  if (error.detail) console.error(error.detail);
  process.exitCode = 1;
});
