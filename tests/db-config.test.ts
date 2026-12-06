import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  DatabaseConfigError,
  connectionString,
  databaseHealthCheck,
  databaseTarget,
  translateSql,
} from "../lib/db";

const MANAGED = ["DATABASE_URL", "DATABASE_DRIVER", "DATABASE_SSL_REJECT_UNAUTHORIZED"] as const;
const saved = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of MANAGED) {
    if (!saved.has(key)) saved.set(key, process.env[key]);
    delete process.env[key];
  }
});

afterAll(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("database configuration", () => {
  it("fails clearly when DATABASE_URL is absent", () => {
    expect(() => connectionString()).toThrow(DatabaseConfigError);
    expect(() => databaseTarget()).toThrow(/DATABASE_URL is required/);
  });

  it("refuses SQLite URLs instead of silently falling back", () => {
    process.env.DATABASE_URL = "sqlite:./data/evidex.db";
    expect(() => databaseTarget()).toThrow(/does not support SQLite/);
    process.env.DATABASE_URL = "file:./data/evidex.db";
    expect(() => databaseTarget()).toThrow(/does not support SQLite/);
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/evidex?sslmode=disable";
    expect(() => databaseTarget()).not.toThrow();
  });

  it("rejects non-PostgreSQL protocols and invalid driver overrides", () => {
    process.env.DATABASE_URL = "mysql://user:pass@localhost/evidex";
    expect(() => databaseTarget()).toThrow(/postgres/);
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/evidex";
    process.env.DATABASE_DRIVER = "sqlite";
    expect(() => databaseTarget()).toThrow(/DATABASE_DRIVER/);
  });

  it("selects node-postgres for local PostgreSQL without TLS", () => {
    process.env.DATABASE_URL = "postgresql://postgres:secret@127.0.0.1:5432/evidex";
    expect(databaseTarget()).toEqual({
      driver: "pg",
      pooled: false,
      host: "127.0.0.1",
      database: "evidex",
      ssl: false,
    });
  });

  it("selects the Neon serverless driver for a pooled Neon URL", () => {
    process.env.DATABASE_URL =
      "postgresql://user:password@ep-cool-name-123456-pooler.eu-central-1.aws.neon.tech/evidex?sslmode=require";
    const target = databaseTarget();
    expect(target.driver).toBe("neon");
    expect(target.pooled).toBe(true);
    expect(target.database).toBe("evidex");
  });

  it("still selects Neon for a direct Neon host and honours DATABASE_DRIVER", () => {
    process.env.DATABASE_URL = "postgresql://user:password@ep-cool-name-123456.eu-central-1.aws.neon.tech/evidex";
    expect(databaseTarget()).toMatchObject({ driver: "neon", pooled: false });
    process.env.DATABASE_DRIVER = "pg";
    expect(databaseTarget().driver).toBe("pg");
  });

  it("requires TLS for remote node-postgres unless disabled explicitly", () => {
    process.env.DATABASE_URL = "postgresql://user:pass@db.internal.example.com:5432/evidex";
    expect(databaseTarget().ssl).toBe(true);
    process.env.DATABASE_URL = "postgresql://user:pass@db.internal.example.com:5432/evidex?sslmode=disable";
    expect(databaseTarget().ssl).toBe(false);
  });

  it("reports a configuration error from the health probe without connecting", async () => {
    const health = await databaseHealthCheck({ timeoutMs: 250 });
    expect(health.ok).toBe(false);
    expect(health.errorCode).toBe("database_not_configured");
    expect(health.driver).toBe("unknown");
  });
});

describe("SQLite dialect translation", () => {
  it("converts placeholders and camelCase aliases", () => {
    expect(translateSql("SELECT a FROM t WHERE b = ? AND c = ?")).toBe("SELECT a FROM t WHERE b = $1 AND c = $2");
    expect(translateSql("SELECT 1 AS sourceKind")).toBe('SELECT 1 AS "sourceKind"');
    expect(translateSql("SELECT 1 AS count")).toBe("SELECT 1 AS count");
  });

  it("keeps question marks inside string literals untouched", () => {
    expect(translateSql("SELECT '?' AS q, value FROM t WHERE id = ?")).toBe("SELECT '?' AS q, value FROM t WHERE id = $1");
  });

  it("translates datetime, date extraction, JSON and LIKE constructs", () => {
    expect(translateSql("SELECT datetime('now') AS t")).toContain("to_char(now() AT TIME ZONE 'UTC'");
    expect(translateSql("SELECT * FROM t WHERE expires_at > datetime('now')")).toContain(
      "expires_at > to_char(now() AT TIME ZONE 'UTC'"
    );
    expect(translateSql("SELECT datetime('now', ?) AS t")).toContain("::interval");
    expect(translateSql("SELECT datetime('now', '-2 hours') AS t")).toContain("interval '-2 hours'");
    expect(translateSql("SELECT json_extract(result_json, '$.classification') FROM t")).toContain(
      "(result_json::jsonb ->> 'classification')"
    );
    expect(translateSql("SELECT * FROM t WHERE name LIKE ?")).toContain(" ILIKE ");
    expect(translateSql("SELECT date(created_at) FROM t")).toContain("(created_at)::date");
  });
});
