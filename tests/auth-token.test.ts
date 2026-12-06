import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Integration coverage for authentication token storage. Runs against a
 * dedicated local PostgreSQL database and never touches a production one.
 *
 * Hermetic by default: it is skipped unless TEST_DATABASE_URL is set, so a
 * checkout without a test database has no hidden dependency.
 */
const url = process.env.TEST_DATABASE_URL?.trim();
const enabled = Boolean(url);

function isLoopback(value: string): boolean {
  try {
    const host = new URL(value).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

let db: typeof import("../lib/db");
let auth: typeof import("../lib/auth");
let userId: number;
const email = `token-qa-${Date.now()}@evidence.test`;

beforeAll(async () => {
  if (!enabled) return;
  if (!isLoopback(url as string)) {
    throw new Error("Refusing to run auth token integration tests against a non-local database.");
  }
  process.env.DATABASE_URL = url as string;
  process.env.DATABASE_DRIVER = "pg";
  db = await import("../lib/db");
  auth = await import("../lib/auth");
  await db.getDb();

  const role = await db.one<{ id: number }>("SELECT id FROM roles WHERE key = 'standard_user'");
  if (!role) throw new Error("standard_user role missing");
  const inserted = await db.run(
    "INSERT INTO users (email, password_hash, name, role_id, status) VALUES (?, ?, ?, ?, 'active')",
    email,
    "test-hash",
    "Token QA",
    role.id
  );
  userId = inserted.lastInsertRowid;
});

afterAll(async () => {
  if (!enabled || !db) return;
  await db.run("DELETE FROM auth_tokens WHERE user_id = ?", userId).catch(() => undefined);
  await db.run("DELETE FROM sessions WHERE user_id = ?", userId).catch(() => undefined);
  await db.run("DELETE FROM users WHERE id = ?", userId).catch(() => undefined);
  await db.closeDb();
});

describe.skipIf(!enabled)("auth token security", () => {
  it("stores only a hash and an expiry, never the raw token", async () => {
    const raw = await auth.createAuthToken(userId, "password_reset", 1);
    expect(raw.length).toBeGreaterThan(20);
    const row = await db.one<{ token_hash: string; expires_at: string }>(
      "SELECT token_hash, expires_at FROM auth_tokens WHERE user_id = ? AND type = 'password_reset'",
      userId
    );
    expect(row?.token_hash).toBe(auth.sha256(raw));
    expect(row?.token_hash).not.toBe(raw);

    const remaining = await db.one<{ minutes: number }>(
      `SELECT (EXTRACT(EPOCH FROM (expires_at::timestamp - (now() AT TIME ZONE 'UTC'))) / 60)::int AS minutes
         FROM auth_tokens WHERE user_id = ? AND type = 'password_reset'`,
      userId
    );
    expect(Number(remaining?.minutes)).toBeGreaterThan(55);
    expect(Number(remaining?.minutes)).toBeLessThanOrEqual(61);
  });

  it("consumes a token exactly once", async () => {
    const raw = await auth.createAuthToken(userId, "password_reset", 1);
    await expect(auth.consumeAuthToken(raw, "password_reset")).resolves.toBe(userId);
    await expect(auth.consumeAuthToken(raw, "password_reset")).resolves.toBeNull();
  });

  it("rejects a token presented for the wrong purpose", async () => {
    const raw = await auth.createAuthToken(userId, "email_verification", 24);
    await expect(auth.consumeAuthToken(raw, "password_reset")).resolves.toBeNull();
    await expect(auth.consumeAuthToken(raw, "email_verification")).resolves.toBe(userId);
  });

  it("rejects an expired token", async () => {
    const raw = auth.randomToken(24);
    await db.run(
      "INSERT INTO auth_tokens (user_id, type, token_hash, expires_at) VALUES (?, 'password_reset', ?, datetime('now', '-2 hours'))",
      userId,
      auth.sha256(raw)
    );
    await expect(auth.consumeAuthToken(raw, "password_reset")).resolves.toBeNull();
  });

  it("invalidates the previous token when a new one is issued", async () => {
    const first = await auth.createAuthToken(userId, "password_reset", 1);
    const second = await auth.createAuthToken(userId, "password_reset", 1);
    await expect(auth.consumeAuthToken(first, "password_reset")).resolves.toBeNull();
    await expect(auth.consumeAuthToken(second, "password_reset")).resolves.toBe(userId);
  });
});
