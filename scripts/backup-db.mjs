#!/usr/bin/env node
/**
 * Creates a consistent SQLite backup with the SQLite online backup API.
 * The source database may be in WAL mode and serving requests; the main file is
 * never copied directly. Existing backups are never deleted.
 */
import { DatabaseSync, backup } from "node:sqlite";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";

const dbPath = path.resolve(process.env.SQLITE_PATH || process.env.DATABASE_PATH || path.join(process.cwd(), "data", "evidex.db"));
if (!existsSync(dbPath)) {
  console.error(`Database not found at ${dbPath}`);
  process.exit(1);
}

const backupDir = path.join(path.dirname(dbPath), "backups");
mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const destination = path.join(backupDir, `evidex-${stamp}.db`);

const db = new DatabaseSync(dbPath);
try {
  await backup(db, destination);
} finally {
  db.close();
}

const verify = new DatabaseSync(destination, { readOnly: true });
try {
  const integrity = verify.prepare("PRAGMA integrity_check").get();
  const foreignKeys = verify.prepare("PRAGMA foreign_key_check").all();
  const requests = verify.prepare("SELECT COUNT(*) AS count FROM verification_requests").get();
  if (integrity?.integrity_check !== "ok" || foreignKeys.length > 0) {
    console.error(`Backup verification failed at ${destination}`);
    console.error({ integrity, foreignKeys });
    process.exit(1);
  }
  console.log(
    `Backup written to ${destination} (${Math.round(statSync(destination).size / 1024)} KiB); ` +
      `integrity ok, foreign keys ok, verification_requests=${Number(requests?.count ?? 0)}`
  );
} finally {
  verify.close();
}
