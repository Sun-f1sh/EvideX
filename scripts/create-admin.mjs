#!/usr/bin/env node
/**
 * Provisions or updates the initial Super Administrator in PostgreSQL.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' npm run admin:create
 *
 * Values are read from the environment or from .env.local. No credential is
 * hardcoded; when ADMIN_PASSWORD is omitted a strong password is generated once
 * and printed. The script never prints an existing password.
 */
import { existsSync, readFileSync } from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import pg from "pg";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.join(process.cwd(), file);
    if (!existsSync(full)) continue;
    for (const line of readFileSync(full, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (!match) continue;
      const key = match[1];
      let value = match[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("hex")}$${hash.toString("hex")}`;
}

function generatePassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let value = "";
  for (let index = 0; index < 20; index += 1) {
    value += alphabet[crypto.randomInt(alphabet.length)];
  }
  return `${value}-9`;
}

loadEnv();

const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("ADMIN_EMAIL must be set to a valid address (environment or .env.local).");
  process.exit(1);
}

let password = process.env.ADMIN_PASSWORD?.trim() || "";
let generated = false;
const supabaseUserId = (process.env.SUPABASE_USER_ID || "").trim();
if (!password && !supabaseUserId) {
  password = generatePassword();
  generated = true;
}
if (password && password.length < 10) {
  console.error("ADMIN_PASSWORD must be at least 10 characters.");
  process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL must be set (Neon or local PostgreSQL).");
  process.exit(1);
}

const local = /(?:localhost|127\.0\.0\.1|::1)/.test(databaseUrl);
const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: local ? undefined : { rejectUnauthorized: true },
});
await client.connect();

try {
  await client.query(readFileSync(path.join(process.cwd(), "db", "schema.postgres.sql"), "utf8"));

  const roles = [
    ["standard_user", "Standard User", 10, "General access: verify medicines, read the reference database, alerts and own reports."],
    ["pharmacist", "Pharmacist / Professional", 20, "Professional access for pharmacy workflows, including batch-level review and exports."],
    ["analyst", "Analyst", 30, "Regulatory intelligence work: alert intake, source synchronisation and all verification records."],
    ["admin", "Administrator", 40, "Operational administration: users, medicine records, alert publication and configuration review."],
    ["super_admin", "Super Administrator", 50, "Full platform authority including data-source credentials, configuration and audit access."],
  ];
  for (const role of roles) {
    await client.query(
      `INSERT INTO roles (key, name, rank, description) VALUES ($1, $2, $3, $4)
       ON CONFLICT (key) DO UPDATE SET name = excluded.name, rank = excluded.rank, description = excluded.description`,
      role
    );
  }

  const superAdmin = await client.query("SELECT id FROM roles WHERE key = 'super_admin'");
  const roleId = superAdmin.rows[0]?.id;
  if (!roleId) throw new Error("super_admin role could not be created.");

  const existing = await client.query("SELECT id FROM users WHERE lower(email) = $1", [email]);
  if (existing.rows.length) {
    const assignments = ["role_id = $1", "status = 'active'", "email_verified_at = COALESCE(email_verified_at, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))", "failed_attempts = 0", "locked_until = NULL", "updated_at = to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')"];
    const values = [roleId];
    if (password) {
      assignments.unshift("password_hash = $" + (values.length + 1));
      values.push(hashPassword(password));
    }
    if (supabaseUserId) {
      assignments.push("supabase_user_id = $" + (values.length + 1));
      values.push(supabaseUserId);
    }
    values.push(existing.rows[0].id);
    await client.query(`UPDATE users SET ${assignments.join(", ")} WHERE id = $${values.length}`, values);
    console.log(`Updated existing account ${email} as Super Administrator. ${password ? "Password " + (generated ? "generated" : "set from ADMIN_PASSWORD") + "." : "Existing password retained."} ${supabaseUserId ? "Linked Supabase identity." : ""}`.trim());
  } else {
    const name = process.env.ADMIN_NAME?.trim() || "EvideX Administrator";
    const columns = ["email", "password_hash", "name", "role_id", "status", "email_verified_at"];
    const placeholders = ["$1", "$2", "$3", "$4", "'active'", "to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')"];
    const values = [email, password ? hashPassword(password) : "", name, roleId];
    if (supabaseUserId) {
      columns.push("supabase_user_id");
      placeholders.push(`$${values.length + 1}`);
      values.push(supabaseUserId);
    }
    await client.query(
      `INSERT INTO users (${columns.join(", ")}) VALUES (${placeholders.join(", ")})`,
      values
    );
    console.log(`Created Super Administrator ${email}. ${password ? "Password " + (generated ? "generated" : "set from ADMIN_PASSWORD") + "." : "No password set; sign in through Supabase Auth."} ${supabaseUserId ? "Linked Supabase identity." : ""}`.trim());
  }

  if (generated) {
    console.log("");
    console.log("One-time generated password (store it in a password manager, then rotate):");
    console.log(password);
    console.log("");
  }
} finally {
  await client.end();
}
