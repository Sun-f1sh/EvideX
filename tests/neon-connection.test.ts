import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Real Neon connectivity suite.
 *
 * It runs only when NEON_TEST_DATABASE_URL points at a Neon database:
 *
 *   NEON_TEST_DATABASE_URL='postgresql://...-pooler...neon.tech/evidex?sslmode=require' \
 *     npm run test:neon
 *
 * The suite applies the idempotent schema, reads application tables, and tests
 * writes, transactions and foreign keys exclusively inside temporary tables in
 * a rolled-back transaction, so it never mutates production records. Run it
 * against a dedicated Neon branch/database, not the production branch.
 */
const neonUrl = process.env.NEON_TEST_DATABASE_URL?.trim();
const enabled = Boolean(neonUrl) && /\.neon\.tech(?:[:/]|$)/.test(neonUrl ?? "");

describe.skipIf(!enabled)("Neon PostgreSQL connectivity", () => {
  let db: typeof import("../lib/db");

  beforeAll(async () => {
    process.env.DATABASE_URL = neonUrl;
    process.env.DATABASE_DRIVER = "neon";
    db = await import("../lib/db");
    await db.getDb();
  }, 60_000);

  afterAll(async () => {
    await db?.closeDb();
  });

  it("uses the Neon serverless driver and reports a complete schema", async () => {
    const health = await db.databaseHealthCheck({ timeoutMs: 30_000 });
    expect(health.driver).toBe("neon");
    expect(health.ok, `missing tables: ${health.missingTables.join(", ")}`).toBe(true);
    expect(health.missingTables).toEqual([]);
    expect(health.missingViews).toEqual([]);
    expect(health.serverVersion).toBeTruthy();
    expect(health.migrations).toBeGreaterThanOrEqual(0);
  }, 60_000);

  it("reads every required table and the dashboard view", async () => {
    for (const table of db.EXPECTED_TABLES) {
      const row = await db.one<{ present: boolean }>("SELECT to_regclass('public.' || ?) IS NOT NULL AS present", table);
      expect(row?.present, `${table} should exist`).toBe(true);
    }
    const view = await db.one<{ present: boolean }>(
      "SELECT to_regclass('public.v_dashboard_counts') IS NOT NULL AS present"
    );
    expect(view?.present).toBe(true);
    const counts = await db.one<{ medicines: number }>("SELECT COUNT(*) AS medicines FROM medicines");
    expect(Number(counts?.medicines ?? -1)).toBeGreaterThanOrEqual(0);
  }, 60_000);

  it("commits temporary writes and enforces foreign keys inside transactions", async () => {
    await expect(
      db.transaction(async () => {
        await db.run("CREATE TEMP TABLE neon_probe_parent (id INTEGER PRIMARY KEY) ON COMMIT DROP");
        await db.run(
          "CREATE TEMP TABLE neon_probe_child (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES neon_probe_parent(id)) ON COMMIT DROP"
        );
        await db.run("INSERT INTO neon_probe_parent (id) VALUES (?)", 1);
        await db.run("INSERT INTO neon_probe_child (id, parent_id) VALUES (?, ?)", 1, 1);
        const child = await db.one<{ parent_id: number }>("SELECT parent_id FROM neon_probe_child WHERE id = 1");
        expect(child?.parent_id).toBe(1);
        // Force the transaction to roll back after the write.
        throw new Error("rollback-probe");
      })
    ).rejects.toThrow("rollback-probe");

    // The connection is usable after the rollback.
    const alive = await db.one<{ ok: number }>("SELECT 1 AS ok");
    expect(alive?.ok).toBe(1);

    // FK enforcement is active on this database.
    await expect(
      db.transaction(async () => {
        await db.run("CREATE TEMP TABLE neon_fk_parent (id INTEGER PRIMARY KEY) ON COMMIT DROP");
        await db.run(
          "CREATE TEMP TABLE neon_fk_child (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES neon_fk_parent(id)) ON COMMIT DROP"
        );
        await db.run("INSERT INTO neon_fk_child (id, parent_id) VALUES (?, ?)", 1, 999);
      })
    ).rejects.toMatchObject({ code: "23503" });
  }, 60_000);

  it("handles concurrent queries on the pooled connection", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) => db.one<{ value: number }>("SELECT ? AS value", index))
    );
    expect(results.map((row) => Number(row?.value))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  }, 60_000);

  it("reconnects after the pool is closed (transient failure recovery)", async () => {
    await db.closeDb();
    const row = await db.one<{ ok: number }>("SELECT 1 AS ok");
    expect(row?.ok).toBe(1);
    const health = await db.databaseHealthCheck({ timeoutMs: 30_000 });
    expect(health.ok).toBe(true);
  }, 60_000);

  it("serialises a transaction-scoped advisory lock on the pooled connection", async () => {
    const key = "evidex:neon-pooled-lock-probe";
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started = false;

    const first = db.withAdvisoryLock(key, async () => {
      started = true;
      await gate;
      return "first";
    });

    for (let attempt = 0; attempt < 200 && !started; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(started, "the first holder should have acquired the lock").toBe(true);

    // A second invocation must not start work while the first holds the lock.
    let competingWorkRan = false;
    const competing = await db.withAdvisoryLock(key, async () => {
      competingWorkRan = true;
      return "competing";
    });
    expect(competing).toEqual({ locked: false });
    expect(competingWorkRan).toBe(false);

    release();
    await expect(first).resolves.toEqual({ locked: true, result: "first" });

    // COMMIT released the lock, so the next invocation can acquire it.
    await expect(db.withAdvisoryLock(key, async () => "third")).resolves.toEqual({ locked: true, result: "third" });
  }, 60_000);

  it("releases the advisory lock when protected work fails", async () => {
    const key = "evidex:neon-pooled-lock-failure";
    await expect(
      db.withAdvisoryLock(key, async () => {
        throw new Error("protected work failed");
      })
    ).rejects.toThrow("protected work failed");

    // Reacquisition succeeding proves the failed transaction released the lock.
    await expect(db.withAdvisoryLock(key, async () => "recovered")).resolves.toEqual({ locked: true, result: "recovered" });
  }, 60_000);
});