import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../lib/db";
import { demoSeedingEnabled, seedReferenceData } from "../lib/seed-data";

/**
 * The demonstration dataset is not regulatory evidence. These tests pin the
 * bootstrap contract: official reference infrastructure is always provisioned,
 * while simulated medicines and alerts are seeded only on explicit opt-in and
 * are always stored with their simulated labels.
 */

interface Executed {
  sql: string;
  params: unknown[];
}

function fakeDb() {
  const executed: Executed[] = [];
  const db: Db = {
    async all() {
      return [];
    },
    async one<T>(sql: string) {
      if (/COUNT\(\*\) AS count FROM medicines/i.test(sql)) return { count: 0 } as T;
      if (/FROM data_sources WHERE key/i.test(sql)) return { id: 7 } as T;
      if (/FROM manufacturers WHERE normalized_name/i.test(sql)) return { id: 3 } as T;
      if (/manufacturer_id FROM medicines/i.test(sql)) return { manufacturer_id: 3 } as T;
      if (/name FROM manufacturers/i.test(sql)) return { name: "Demo Manufacturer" } as T;
      return undefined;
    },
    async run(sql: string, ...params: unknown[]) {
      executed.push({ sql, params });
      return { changes: 1, lastInsertRowid: 1 };
    },
  };
  return { db, executed };
}

function matching(executed: Executed[], table: string): Executed[] {
  return executed.filter((entry) => new RegExp(`INSERT\\s+INTO\\s+${table}\\b`, "i").test(entry.sql));
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("simulated demonstration seeding", () => {
  it("is disabled in production by default", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SEED_SIMULATED_DATA", "");
    expect(demoSeedingEnabled()).toBe(false);
  });

  it("is enabled outside production by default", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("SEED_SIMULATED_DATA", "");
    expect(demoSeedingEnabled()).toBe(true);
  });

  it("honours an explicit opt-in or opt-out", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SEED_SIMULATED_DATA", "1");
    expect(demoSeedingEnabled()).toBe(true);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SEED_SIMULATED_DATA", "0");
    expect(demoSeedingEnabled()).toBe(false);
  });

  it("provisions reference infrastructure but no demonstration records in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SEED_SIMULATED_DATA", "");
    const { db, executed } = fakeDb();

    await seedReferenceData(db);

    expect(matching(executed, "data_sources")).toHaveLength(7);
    expect(matching(executed, "data_sources")[0].params).toContain("fda-openfda-enforcement");
    expect(matching(executed, "app_config").length).toBeGreaterThan(0);
    expect(matching(executed, "medicines")).toEqual([]);
    expect(matching(executed, "regulatory_alerts")).toEqual([]);
    expect(matching(executed, "licences")).toEqual([]);
    expect(matching(executed, "batches")).toEqual([]);
  });

  it("seeds demonstration records only on explicit opt-in, always labelled simulated", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SEED_SIMULATED_DATA", "1");
    const { db, executed } = fakeDb();

    await seedReferenceData(db);

    const medicines = matching(executed, "medicines");
    expect(medicines.length).toBeGreaterThan(0);
    for (const entry of medicines) {
      expect(entry.sql).toContain("'simulated', 'active'");
      expect(entry.params.join(" ")).toMatch(/simulated/i);
    }

    const alerts = matching(executed, "regulatory_alerts");
    expect(alerts.length).toBeGreaterThan(0);
    for (const entry of alerts) {
      expect(entry.sql).toContain("'simulated'");
      expect(entry.sql).toContain("not a regulatory authority");
      expect(entry.params[0]).toMatch(/^Simulated /);
      expect(entry.params[0]).not.toMatch(/official/i);
    }

    const licences = matching(executed, "licences");
    expect(licences.length).toBeGreaterThan(0);
    for (const entry of licences) {
      expect(entry.sql).toContain("Simulated demonstration licence");
      expect(entry.params[0]).toMatch(/^SIM-/);
    }
  });
});
