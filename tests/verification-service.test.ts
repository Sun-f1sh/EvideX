import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "../lib/auth";

/**
 * Integration coverage: runs the real service against a dedicated PostgreSQL
 * database and asserts the stored verification row, its findings and its
 * sources — not just the in-memory engine result.
 *
 * Hermetic by default: it is skipped unless TEST_DATABASE_URL is set, so a
 * checkout without a test database has no hidden dependency.
 */
const testUrl = process.env.TEST_DATABASE_URL?.trim();
const enabled = Boolean(testUrl);

function isLoopback(value: string): boolean {
  try {
    const host = new URL(value).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

let db: typeof import("../lib/db");
let service: typeof import("../lib/verification/service");
let user: SessionUser;

beforeAll(async () => {
  if (!enabled) return;
  const url = testUrl as string;
  if (!isLoopback(url)) {
    throw new Error("Refusing to run destructive integration tests against a non-local database.");
  }
  process.env.DATABASE_URL = url;
  process.env.DATABASE_DRIVER = "pg";

  db = await import("../lib/db");
  service = await import("../lib/verification/service");
  await db.getDb();

  // Replace the seeded demonstration set with controlled fixtures.
  await db.run(
    "TRUNCATE verification_requests, reports, verification_findings, verification_sources, verification_annotations, regulatory_alerts, batches, medicines, ocr_scans, sync_jobs, audit_logs RESTART IDENTITY CASCADE"
  );
  await db.run("DELETE FROM users WHERE email = ?", "qa@evidence.test");

  const role = await db.one<{ id: number }>("SELECT id FROM roles WHERE key = 'standard_user'");
  if (!role) throw new Error("standard_user role missing");
  await db.run(
    "INSERT INTO users (email, password_hash, name, role_id, status) VALUES (?, ?, ?, ?, 'active')",
    "qa@evidence.test",
    "test-hash",
    "QA Reviewer",
    role.id
  );
  const account = await db.one<{ id: number }>("SELECT id FROM users WHERE email = ?", "qa@evidence.test");
  if (!account) throw new Error("test user missing");
  user = { id: account.id, email: "qa@evidence.test", name: "QA Reviewer", roleKey: "standard_user" } as unknown as SessionUser;

  const labelSource = await db.one<{ id: number }>("SELECT id FROM data_sources WHERE key = 'fda-openfda-label'");
  const enforcementSource = await db.one<{ id: number }>("SELECT id FROM data_sources WHERE key = 'fda-openfda-enforcement'");
  const simulatedSource = await db.one<{ id: number }>("SELECT id FROM data_sources WHERE key = 'evidex-simulated'");
  if (!labelSource || !enforcementSource || !simulatedSource) throw new Error("data sources missing");

  await db.run(
    "INSERT INTO manufacturers (name, normalized_name, country) VALUES (?, ?, 'United States') ON CONFLICT (normalized_name) DO NOTHING",
    "Cipla Ltd",
    "cipla"
  );
  const manufacturer = await db.one<{ id: number }>("SELECT id FROM manufacturers WHERE normalized_name = ?", "cipla");
  if (!manufacturer) throw new Error("manufacturer missing");

  const medicineId = (await db.run(
    `INSERT INTO medicines
      (name, brand, normalized_name, composition, strength, dosage_form, manufacturer_id, record_type, status,
       description, data_source_id, source_url, source_ref, retrieved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'official', 'active', ?, ?, ?, ?, datetime('now'))`,
    "Chericof",
    "Chericof",
    "chericof",
    "Chlorpheniramine maleate + Codeine phosphate",
    "4 mg + 10 mg per 5 ml",
    "Syrup",
    manufacturer.id,
    "Product label metadata published by the U.S. FDA through openFDA.",
    labelSource.id,
    "https://api.fda.gov/drug/label.json?search=id%3A%22label-fixture%22",
    "label-fixture"
  )).lastInsertRowid;

  await db.run(
    `INSERT INTO batches (medicine_id, batch_number, normalized_batch, manufactured_on, expires_on, status, data_source_id, retrieved_at)
     VALUES (?, 'L60645', 'L60645', '2025-03-01', '2027-11-30', 'active', ?, datetime('now'))`,
    medicineId,
    labelSource.id
  );

  await db.run(
    `INSERT INTO regulatory_alerts
      (title, alert_type, medicine_name, batch_number, manufacturer_name, authority, publication_date, scope, severity,
       source_url, data_source_id, external_ref, status, verification_level, summary, retrieved_at)
     VALUES (?, 'recall', 'Chericof', 'L60645', 'Cipla Ltd', 'U.S. Food and Drug Administration', '2026-10-01', 'batch',
             'high', ?, ?, 'D-900-2026', 'active', 'official_source', ?, datetime('now'))`,
    "Class II recall — Chericof syrup batch L60645",
    "https://api.fda.gov/drug/enforcement.json?search=recall_number%3A%22D-900-2026%22&limit=1",
    enforcementSource.id,
    "Recall notice for the fixture batch."
  );

  await db.run(
    `INSERT INTO regulatory_alerts
      (title, alert_type, medicine_name, batch_number, manufacturer_name, authority, publication_date, scope, severity,
       source_url, data_source_id, external_ref, status, verification_level, summary, retrieved_at)
     VALUES (?, 'recall', 'Progesterone 100 mg/mL in Corn Oil Injection', NULL, 'Essential Wellness Pharmacy',
             'U.S. Food and Drug Administration', '2026-09-15', 'unknown', 'medium', ?, ?, 'D-901-2026', 'active',
             'official_source', ?, datetime('now'))`,
    "Class II — Progesterone 100 mg/mL in Corn Oil Injection",
    "https://api.fda.gov/drug/enforcement.json?search=recall_number%3A%22D-901-2026%22&limit=1",
    enforcementSource.id,
    "Unrelated enforcement record used to test false-positive prevention."
  );

  const simulatedMedicineId = (await db.run(
    `INSERT INTO medicines
      (name, brand, normalized_name, composition, strength, dosage_form, record_type, status, description,
       data_source_id, source_ref, retrieved_at)
     VALUES (?, ?, ?, ?, ?, ?, 'simulated', 'active', ?, ?, ?, datetime('now'))`,
    "Zincovit",
    "Zincovit",
    "zincovit",
    "Multivitamin + Multimineral",
    "Each tablet",
    "Film-coated tablet",
    "Simulated demonstration record.",
    simulatedSource.id,
    "SIM-1013"
  )).lastInsertRowid;

  await db.run(
    `INSERT INTO batches (medicine_id, batch_number, normalized_batch, manufactured_on, expires_on, status, data_source_id, retrieved_at)
     VALUES (?, 'ZVT26190', 'ZVT26190', '2025-03-01', '2027-11-30', 'active', ?, datetime('now'))`,
    simulatedMedicineId,
    simulatedSource.id
  );

  await db.run(
    `INSERT INTO regulatory_alerts
      (title, alert_type, medicine_name, batch_number, manufacturer_name, authority, publication_date, scope, severity,
       source_url, data_source_id, external_ref, status, verification_level, summary, retrieved_at)
     VALUES (?, 'quality_defect', 'Zincovit', 'ZVT26190', 'Apex Laboratories',
             'EvideX simulated dataset (not a regulatory authority)', '2026-09-12', 'batch', 'high', NULL, ?, 'SIM-ALERT-1',
             'active', 'simulated', ?, datetime('now'))`,
    "Simulated quality defect notice — Zincovit batch ZVT26190",
    simulatedSource.id,
    "Simulated demonstration notice. Not a real regulatory record."
  );
});

afterAll(async () => {
  if (!enabled || !db) return;
  await db.closeDb();
});

describe.skipIf(!enabled)("verification service persistence", () => {
  it("stores an official alert result with its source and finding rows", async () => {
    const outcome = await service.executeVerification({
      user,
      input: { name: "Chericof", batchNumber: "L60645", manufacturer: "Cipla Ltd" },
      source: "manual",
    });

    expect(outcome.result.classification).toBe("official_alert");
    expect(outcome.result.evidenceLevel).toBe("official");

    const stored = await db.one<{ classification: string; evidence_level: string; engine_version: string; result_json: string; confidence: number }>(
      "SELECT classification, evidence_level, engine_version, result_json, confidence FROM verification_requests WHERE id = ?",
      outcome.requestId
    );
    expect(stored?.classification).toBe("official_alert");
    expect(stored?.evidence_level).toBe("official");
    expect(stored?.engine_version).toBe("evidence-v2");
    // Numeric confidence is no longer written or surfaced.
    expect(stored?.confidence).toBe(0);

    const resultJson = JSON.parse(stored?.result_json ?? "{}") as {
      alerts?: Array<{ id: number; externalRef?: string }>;
      uncertainty?: string[];
    };
    expect(resultJson.alerts).toHaveLength(1);
    expect(resultJson.alerts?.[0].externalRef).toBe("D-900-2026");

    const batchFinding = await db.one<{ status: string }>(
      "SELECT status FROM verification_findings WHERE request_id = ? AND field = 'batchNumber'",
      outcome.requestId
    );
    expect(batchFinding?.status).toBe("match");

    const officialSource = await db.one<{ reference: string; kind: string }>(
      "SELECT reference, kind FROM verification_sources WHERE request_id = ? AND reference = 'D-900-2026'",
      outcome.requestId
    );
    expect(officialSource?.reference).toBe("D-900-2026");
    expect(officialSource?.kind).toBe("official");

    const detail = await service.verificationDetail(outcome.requestId);
    expect(detail?.alerts).toHaveLength(1);
    expect(detail?.evidenceLevel).toBe("official");
    expect(detail?.isLegacy).toBe(false);
  });

  it("does not let a simulated alert alter a stored classification", async () => {
    const outcome = await service.executeVerification({
      user,
      input: { name: "Zincovit", batchNumber: "ZVT26190", manufacturer: "Apex Laboratories" },
      source: "manual",
    });

    expect(outcome.result.classification).toBe("unverified_reference");
    expect(outcome.result.evidenceLevel).toBe("demonstration");
    expect(outcome.result.alerts).toHaveLength(0);
    expect(outcome.result.demonstrationAlerts).toHaveLength(1);

    const stored = await db.one<{ classification: string; evidence_level: string; result_json: string }>(
      "SELECT classification, evidence_level, result_json FROM verification_requests WHERE id = ?",
      outcome.requestId
    );
    expect(stored?.classification).toBe("unverified_reference");
    expect(stored?.evidence_level).toBe("demonstration");

    const resultJson = JSON.parse(stored?.result_json ?? "{}") as {
      alerts?: unknown[];
      demonstrationAlerts?: Array<{ id: number }>;
    };
    expect(resultJson.alerts).toHaveLength(0);
    expect(resultJson.demonstrationAlerts).toHaveLength(1);
  });

  it("stores a different batch as unverified rather than an exact match", async () => {
    const outcome = await service.executeVerification({
      user,
      input: { name: "Chericof", batchNumber: "ZZ99999", manufacturer: "Cipla Ltd" },
      source: "manual",
    });

    expect(outcome.result.classification).toBe("unverified_reference");
    expect(outcome.result.evidenceLevel).toBe("partial");

    const stored = await db.one<{ matched_batch_id: number | null; classification: string }>(
      "SELECT matched_batch_id, classification FROM verification_requests WHERE id = ?",
      outcome.requestId
    );
    expect(stored?.matched_batch_id).toBeNull();
    expect(stored?.classification).toBe("unverified_reference");

    const batchFinding = await db.one<{ status: string; explanation: string }>(
      "SELECT status, explanation FROM verification_findings WHERE request_id = ? AND field = 'batchNumber'",
      outcome.requestId
    );
    expect(batchFinding?.status).toBe("unknown");
    expect(batchFinding?.explanation).toMatch(/not by itself evidence of falsification/i);

    const alert = await db.one<{ count: number }>(
      "SELECT COUNT(*) AS count FROM verification_sources WHERE request_id = ? AND reference = 'D-900-2026'",
      outcome.requestId
    );
    expect(Number(alert?.count ?? 0)).toBe(0);
  });

  it("does not treat an unrelated official alert as applicable", async () => {
    const outcome = await service.executeVerification({
      user,
      input: { name: "Chericof", batchNumber: "L60645", manufacturer: "Cipla Ltd" },
      source: "manual",
    });
    const alertIds = outcome.result.alerts.map((alert) => alert.id);
    expect(alertIds).toHaveLength(1);
    expect(outcome.result.summary).toMatch(/traceable official alert/i);
  });
});
