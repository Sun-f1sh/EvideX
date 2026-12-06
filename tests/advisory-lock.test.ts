import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { withAdvisoryLockOnClient } from "../lib/db";

/**
 * Advisory-lock strategy tests with a fake client.
 *
 * The behaviour under test is the SQL contract, not the driver: a
 * transaction-scoped lock acquired inside one transaction, the protected work
 * running on that same client, and the server releasing the lock at COMMIT or
 * ROLLBACK. Session-level advisory locks are never used, because a
 * transaction-pooling proxy (PgBouncer, Neon pooler) can hand the backend that
 * owns the lock to another client or route the unlock elsewhere.
 */

interface Statement {
  text: string;
  params: unknown[];
}

class FakeClient {
  readonly queries: Statement[] = [];
  released = false;
  private held: string | null = null;

  constructor(private readonly locks: Set<string>) {}

  async query(text: string, params: unknown[] = []) {
    this.queries.push({ text, params });
    const statement = text.trim();
    const upper = statement.toUpperCase();
    if (upper === "BEGIN" || upper.startsWith("SET LOCAL")) return { rows: [] };
    if (statement.includes("pg_try_advisory_xact_lock")) {
      const key = String(params[0]);
      if (this.locks.has(key)) return { rows: [{ locked: false }] };
      this.locks.add(key);
      this.held = key;
      return { rows: [{ locked: true }] };
    }
    if (upper === "COMMIT" || upper === "ROLLBACK") {
      // The server releases transaction-scoped advisory locks at transaction end.
      if (this.held) this.locks.delete(this.held);
      this.held = null;
      return { rows: [] };
    }
    return { rows: [] };
  }

  release() {
    this.released = true;
    if (this.held) this.locks.delete(this.held);
    this.held = null;
  }

  asClient(): PoolClient {
    return this as unknown as PoolClient;
  }
}

describe("transaction-scoped advisory locking", () => {
  it("serialises concurrent acquisitions of the same key", async () => {
    const locks = new Set<string>();
    const first = new FakeClient(locks);
    const second = new FakeClient(locks);
    let secondWorkRan = false;
    let heldDuringWork = false;

    const result = await withAdvisoryLockOnClient(first.asClient(), "evidex:scheduled-sync", async () => {
      heldDuringWork = locks.has("evidex:scheduled-sync");
      const competing = await withAdvisoryLockOnClient(second.asClient(), "evidex:scheduled-sync", async () => {
        secondWorkRan = true;
        return "second";
      });
      expect(competing).toEqual({ locked: false });
      return "first";
    });

    expect(result).toEqual({ locked: true, result: "first" });
    expect(heldDuringWork).toBe(true);
    expect(secondWorkRan).toBe(false);
    // The competing attempt rolled back instead of pretending to hold the lock.
    expect(second.queries.map((query) => query.text.trim())).toContain("ROLLBACK");
    expect(second.queries.map((query) => query.text.trim())).not.toContain("COMMIT");
    // COMMIT released the lock for the next invocation.
    expect(locks.size).toBe(0);
  });

  it("releases the lock when the protected work fails, without committing", async () => {
    const locks = new Set<string>();
    const client = new FakeClient(locks);

    await expect(
      withAdvisoryLockOnClient(client.asClient(), "evidex:scheduled-sync", async () => {
        expect(locks.has("evidex:scheduled-sync")).toBe(true);
        throw new Error("source synchronisation failed");
      })
    ).rejects.toThrow("source synchronisation failed");

    const statements = client.queries.map((query) => query.text.trim());
    expect(statements).toContain("ROLLBACK");
    expect(statements).not.toContain("COMMIT");
    expect(locks.size).toBe(0);

    // A later invocation is not blocked by the failed one.
    const retry = await withAdvisoryLockOnClient(new FakeClient(locks).asClient(), "evidex:scheduled-sync", async () => "recovered");
    expect(retry).toEqual({ locked: true, result: "recovered" });
    expect(locks.size).toBe(0);
  });

  it("releases the lock when the connection dies mid-work", async () => {
    const locks = new Set<string>();
    const client = new FakeClient(locks);

    await expect(
      withAdvisoryLockOnClient(client.asClient(), "evidex:scheduled-sync", async () => {
        // Simulate the pooled backend being terminated: the server drops the
        // session and therefore every transaction-scoped lock with it.
        client.release();
        throw new Error("Connection terminated unexpectedly");
      })
    ).rejects.toThrow("Connection terminated unexpectedly");

    expect(locks.size).toBe(0);
  });

  it("runs the work inside one transaction on the locked client only", async () => {
    const locks = new Set<string>();
    const client = new FakeClient(locks);

    await withAdvisoryLockOnClient(client.asClient(), "evidex:scheduled-sync", async () => {
      const lockedAt = client.queries.length;
      expect(lockedAt).toBe(3); // BEGIN, SET LOCAL, pg_try_advisory_xact_lock
      expect(locks.has("evidex:scheduled-sync")).toBe(true);
    });

    const statements = client.queries.map((query) => query.text.trim());
    expect(statements[0]).toBe("BEGIN");
    expect(statements[1]).toBe("SET LOCAL statement_timeout = 15000");
    expect(statements[2]).toContain("pg_try_advisory_xact_lock");
    expect(statements[statements.length - 1]).toBe("COMMIT");
  });

  it("never issues a session-level advisory lock or unlock (pooled-connection safe)", async () => {
    const locks = new Set<string>();
    const client = new FakeClient(locks);

    await withAdvisoryLockOnClient(client.asClient(), "evidex:scheduled-sync", async () => "ok");
    await withAdvisoryLockOnClient(new FakeClient(locks).asClient(), "evidex:scheduled-sync", async () => {
      throw new Error("boom");
    }).catch(() => undefined);

    const sql = client.queries.map((query) => query.text).join("\n");
    expect(sql).toContain("pg_try_advisory_xact_lock");
    expect(sql).not.toMatch(/pg_advisory_lock\s*\(/);
    expect(sql).not.toMatch(/pg_try_advisory_lock\s*\(/);
    expect(sql).not.toMatch(/pg_advisory_unlock\s*\(/);
    expect(sql).not.toMatch(/\bBEGIN\b[\s\S]*\bBEGIN\b/);
  });
});
