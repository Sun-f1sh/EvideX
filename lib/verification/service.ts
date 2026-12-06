import crypto from "node:crypto";
import { all, getConfig, one, run, transaction } from "../db";
import { audit } from "../audit";
import type { Classification } from "../format";
import type { SessionUser } from "../auth";
import { can } from "../permissions";
import {
  DEFAULT_THRESHOLDS,
  verifyMedicine,
  type AlertReview,
  type EngineAlert,
  type EngineMedicine,
  type EvidenceLevel,
  type EvidenceSourceInfo,
  type Thresholds,
  type VerificationInput,
  type VerificationResult,
} from "./engine";

interface MedicineRow {
  id: number;
  name: string;
  brand: string | null;
  composition: string | null;
  strength: string | null;
  dosage_form: string | null;
  record_type: EngineMedicine["recordType"];
  source_url: string | null;
  source_ref: string | null;
  retrieved_at: string | null;
  updated_at: string | null;
  manufacturer_name: string | null;
  licence_number: string | null;
  source_name: string | null;
  source_kind: string | null;
  source_category: string | null;
}

export async function loadEngineMedicines(): Promise<EngineMedicine[]> {
  const rows = await all<MedicineRow>(
    `SELECT m.id, m.name, m.brand, m.composition, m.strength, m.dosage_form, m.record_type, m.source_url,
            m.source_ref, m.retrieved_at, m.updated_at,
            man.name AS manufacturer_name,
            (SELECT number FROM licences l WHERE l.manufacturer_id = m.manufacturer_id ORDER BY l.id LIMIT 1) AS licence_number,
            ds.name AS source_name, ds.kind AS source_kind, ds.evidence_category AS source_category
       FROM medicines m
       LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
       LEFT JOIN data_sources ds ON ds.id = m.data_source_id
      WHERE m.status = 'active'
      ORDER BY m.name COLLATE NOCASE`
  );
  const batches = await all<{
    id: number;
    medicine_id: number;
    batch_number: string;
    manufactured_on: string | null;
    expires_on: string | null;
    status: string;
  }>("SELECT id, medicine_id, batch_number, manufactured_on, expires_on, status FROM batches WHERE status = 'active'");
  const grouped = new Map<number, EngineMedicine["batches"]>();
  for (const batch of batches) {
    const list = grouped.get(batch.medicine_id) ?? [];
    list.push({
      id: batch.id,
      batchNumber: batch.batch_number,
      manufacturedOn: batch.manufactured_on,
      expiresOn: batch.expires_on,
      status: batch.status,
    });
    grouped.set(batch.medicine_id, list);
  }
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    brand: row.brand,
    composition: row.composition,
    strength: row.strength,
    dosageForm: row.dosage_form,
    manufacturerName: row.manufacturer_name,
    licenceNumber: row.licence_number,
    recordType: row.record_type,
    sourceName: row.source_name,
    sourceUrl: row.source_url,
    sourceReference: row.source_ref,
    sourceKind: row.source_kind,
    sourceEvidenceCategory: row.source_category,
    retrievedAt: row.retrieved_at,
    updatedAt: row.updated_at,
    batches: grouped.get(row.id) ?? [],
  }));
}

export async function loadEngineAlerts(): Promise<EngineAlert[]> {
  return await all<EngineAlert>(
    `SELECT a.id, a.title, a.alert_type AS alertType, a.medicine_id AS medicineId, a.medicine_name AS medicineName,
            a.batch_number AS batchNumber, a.manufacturer_name AS manufacturerName, a.authority,
            a.publication_date AS publicationDate, a.severity, a.verification_level AS verificationLevel,
            a.source_url AS sourceUrl, a.summary, a.status, a.external_ref AS externalRef, a.scope,
            COALESCE(a.retrieved_at, a.last_checked_at) AS retrievedAt,
            ds.key AS sourceKey, ds.kind AS sourceKind, ds.authority AS sourceAuthority,
            ds.evidence_category AS sourceEvidenceCategory
       FROM regulatory_alerts a
       LEFT JOIN data_sources ds ON ds.id = a.data_source_id`
  );
}

export async function loadEvidenceSources(): Promise<EvidenceSourceInfo[]> {
  const rows = await all<{
    key: string;
    name: string;
    kind: string;
    authority: string;
    evidence_category: string | null;
    enabled: number;
    coverage_note: string | null;
    docs_url: string | null;
    last_synced_at: string | null;
  }>(
    `SELECT key, name, kind, authority, evidence_category, enabled, coverage_note, docs_url, last_synced_at FROM data_sources ORDER BY id`
  );
  return rows.map((row) => ({
    key: row.key,
    name: row.name,
    kind: row.kind,
    authority: row.authority,
    evidenceCategory: row.evidence_category ?? "none",
    enabled: Boolean(row.enabled),
    coverageNote: row.coverage_note,
    docsUrl: row.docs_url,
    retrievedAt: row.last_synced_at,
  }));
}

export async function thresholds(): Promise<Thresholds> {
  const stored = await getConfig<Partial<Thresholds>>("verification.thresholds", {});
  return { ...DEFAULT_THRESHOLDS, ...stored };
}

export function publicId(): string {
  return `EVX-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export interface ExecuteResult {
  requestId: number;
  publicId: string;
  reportNumber: string;
  reportId: number;
  createdAt: string;
  result: VerificationResult;
}

export async function executeVerification(options: {
  user: SessionUser;
  input: VerificationInput;
  ip?: string | null;
  source?: string;
  scanId?: number | null;
}): Promise<ExecuteResult> {
  const started = Date.now();
  const settings = await thresholds();
  const medicines = await loadEngineMedicines();
  const alerts = await loadEngineAlerts();
  const sources = await loadEvidenceSources();
  const result = verifyMedicine(options.input, medicines, alerts, settings, { sources });
  const duration = Date.now() - started;
  const identifier = publicId();
  const year = new Date().getUTCFullYear();
  const resultJson = JSON.stringify(result);

  const persisted = await transaction(async () => {
    const inserted = await run(
      `INSERT INTO verification_requests
        (public_id, user_id, input_json, classification, evidence_level, engine_version, result_json, confidence, match_score,
         matched_medicine_id, matched_batch_id, matched_name, summary, limitations, source_summary_json, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)`,
      identifier,
      options.user.id,
      JSON.stringify({ ...options.input, source: options.source ?? "manual", scanId: options.scanId ?? null }),
      result.classification,
      result.evidenceLevel,
      result.engineVersion,
      resultJson,
      result.matchedMedicineId,
      result.matchedBatchId,
      result.matchedName,
      result.summary,
      result.limitations,
      JSON.stringify(result.sources),
      duration
    );
    const requestId = inserted.lastInsertRowid;

    for (const finding of result.findings) {
      await run(
        `INSERT INTO verification_findings (request_id, field, label, submitted, matched, status, severity, explanation, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        requestId,
        finding.field,
        finding.label,
        finding.submitted,
        finding.matched,
        finding.status,
        finding.severity,
        finding.explanation,
        finding.source
      );
    }
    for (const source of result.sources) {
      await run(
        `INSERT INTO verification_sources (request_id, name, kind, url, reference, retrieved_at, note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        requestId,
        source.name,
        source.kind,
        source.url,
        source.reference,
        source.retrievedAt,
        source.note
      );
    }
    const reportId = (await run(
      "INSERT INTO reports (report_number, request_id, user_id, title) VALUES (?, ?, ?, ?)",
      `PENDING-${identifier}`,
      requestId,
      options.user.id,
      `Verification report — ${options.input.name ?? options.input.batchNumber ?? "submitted details"}`
    )).lastInsertRowid;
    const reportNumber = `EVX-${year}-${String(reportId).padStart(6, "0")}`;
    await run("UPDATE reports SET report_number = ? WHERE id = ?", reportNumber, reportId);

    await audit({
      actorId: options.user.id,
      actorEmail: options.user.email,
      action: "verification.created",
      entityType: "verification_request",
      entityId: requestId,
      metadata: {
        classification: result.classification,
        evidenceLevel: result.evidenceLevel,
        engineVersion: result.engineVersion,
        medicine: options.input.name ?? null,
        batch: options.input.batchNumber ?? null,
        appliedAlerts: result.alerts.map((alert) => alert.id),
        source: options.source ?? "manual",
      },
      ip: options.ip ?? null,
    });

    return { requestId, reportId, reportNumber };
  });

  const created = await one<{ created_at: string }>("SELECT created_at FROM verification_requests WHERE id = ?", persisted.requestId);

  return {
    ...persisted,
    publicId: identifier,
    createdAt: created?.created_at ?? new Date().toISOString(),
    result,
  };
}

export interface VerificationDetail {
  id: number;
  publicId: string;
  createdAt: string;
  userId: number | null;
  userName: string | null;
  input: VerificationInput & { source?: string; scanId?: number | null };
  classification: Classification;
  evidenceLevel: EvidenceLevel;
  engineVersion: string;
  isLegacy: boolean;
  matchedName: string | null;
  matchedMedicineId: number | null;
  summary: string;
  limitations: string;
  durationMs: number;
  findings: Array<{
    field: string;
    label: string;
    submitted: string | null;
    matched: string | null;
    status: string;
    severity: string;
    explanation: string;
    source: string | null;
  }>;
  sources: Array<{
    name: string;
    kind: string;
    url: string | null;
    reference: string | null;
    retrievedAt: string | null;
    note: string | null;
  }>;
  reportNumber: string | null;
  reportId: number | null;
  alerts: EngineAlert[];
  alertReviews: AlertReview[];
  demonstrationAlerts: EngineAlert[];
  missingInformation: string[];
  uncertainty: string[];
  nextSteps: string[];
  annotations: Array<{
    code: string;
    previousValue: string | null;
    note: string;
    createdAt: string;
  }>;
}

interface RequestRow {
  id: number;
  public_id: string;
  user_id: number | null;
  input_json: string;
  classification: Classification;
  evidence_level: string | null;
  engine_version: string | null;
  result_json: string | null;
  evidence_confidence?: number;
  match_score?: number;
  matched_medicine_id: number | null;
  matched_name: string | null;
  summary: string;
  limitations: string;
  duration_ms: number;
  created_at: string;
  user_name: string | null;
  report_number: string | null;
  report_id: number | null;
}

interface StoredResult {
  alerts?: EngineAlert[];
  alertReviews?: AlertReview[];
  demonstrationAlerts?: EngineAlert[];
  missingInformation?: string[];
  uncertainty?: string[];
  nextSteps?: string[];
  evidenceLevel?: string;
  engineVersion?: string;
}

function parseStoredResult(value: string | null): StoredResult {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as StoredResult;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export async function verificationDetail(id: number): Promise<VerificationDetail | null> {
  const row = await one<RequestRow>(
    `SELECT v.*, u.name AS user_name, r.report_number, r.id AS report_id
       FROM verification_requests v
       LEFT JOIN users u ON u.id = v.user_id
       LEFT JOIN reports r ON r.request_id = v.id
      WHERE v.id = ?`,
    id
  );
  if (!row) return null;

  const findings = await all<VerificationDetail["findings"][number]>(
    `SELECT field, label, submitted, matched, status, severity, explanation, source
       FROM verification_findings WHERE request_id = ? ORDER BY id`,
    id
  );
  const sources = await all<{
    name: string;
    kind: string;
    url: string | null;
    reference: string | null;
    retrieved_at: string | null;
    note: string | null;
  }>("SELECT name, kind, url, reference, retrieved_at, note FROM verification_sources WHERE request_id = ? ORDER BY id", id);

  const input = JSON.parse(row.input_json) as VerificationInput & { source?: string; scanId?: number | null };
  const stored = parseStoredResult(row.result_json);
  const isLegacy = (row.engine_version ?? "legacy").startsWith("legacy");
  const annotations = (await all<{
    code: string;
    previous_value: string | null;
    note: string;
    created_at: string;
  }>(
    `SELECT code, previous_value, note, created_at FROM verification_annotations
      WHERE request_id = ? AND reverted_at IS NULL ORDER BY id`,
    id
  )).map((annotation) => ({
    code: annotation.code,
    previousValue: annotation.previous_value,
    note: annotation.note,
    createdAt: annotation.created_at,
  }));
  // An annotated candidate was not evidence. Its label source is hidden from the
  // read model (never deleted) so it cannot be mistaken for a searched source.
  const excludedCandidateSources = new Set<string>();
  for (const annotation of annotations) {
    if (!annotation.previousValue) continue;
    const candidate = await one<{ source_ref: string | null }>(
      "SELECT source_ref FROM medicines WHERE name = ? AND source_ref IS NOT NULL LIMIT 1",
      annotation.previousValue
    );
    if (candidate?.source_ref) excludedCandidateSources.add(candidate.source_ref);
  }

  return {
    id: row.id,
    publicId: row.public_id,
    createdAt: row.created_at,
    userId: row.user_id,
    userName: row.user_name,
    input,
    classification: row.classification,
    evidenceLevel: (row.evidence_level ?? "legacy") as EvidenceLevel,
    engineVersion: row.engine_version ?? "legacy",
    isLegacy,
    matchedName: annotations.length ? null : row.matched_name,
    matchedMedicineId: row.matched_medicine_id,
    summary: row.summary,
    limitations: row.limitations,
    durationMs: row.duration_ms,
    findings,
    sources: sources
      .filter((source) => !source.reference || !excludedCandidateSources.has(source.reference))
      .map((source) => ({
      name: source.name,
      kind: source.kind,
      url: source.url,
      reference: source.reference,
      retrievedAt: source.retrieved_at,
      note: source.note,
      })),
    reportNumber: row.report_number,
    reportId: row.report_id,
    // Stored alert evidence only. Legacy rows did not persist which alerts were
    // applied, so none are reconstructed (re-querying would fabricate linkage).
    alerts: isLegacy ? [] : stored.alerts ?? [],
    alertReviews: isLegacy ? [] : stored.alertReviews ?? [],
    demonstrationAlerts: isLegacy ? [] : stored.demonstrationAlerts ?? [],
    missingInformation: isLegacy ? [] : stored.missingInformation ?? [],
    uncertainty: isLegacy ? [] : stored.uncertainty ?? [],
    nextSteps: isLegacy ? [] : stored.nextSteps ?? [],
    annotations,
  };
}

export function canReadVerification(user: SessionUser, ownerId: number | null): boolean {
  if (can(user.roleKey, "verification.read_all")) return true;
  return ownerId !== null && ownerId === user.id;
}

export interface HistoryFilters {
  search?: string;
  classification?: string;
  from?: string;
  to?: string;
  medicine?: string;
  userId?: number;
  limit: number;
  offset: number;
}

export async function listVerificationHistory(filters: HistoryFilters) {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (filters.userId) {
    clauses.push("v.user_id = ?");
    params.push(filters.userId);
  }
  if (filters.search) {
    clauses.push("(v.public_id LIKE ? OR v.matched_name LIKE ? OR v.input_json LIKE ? OR v.summary LIKE ?)");
    const term = `%${filters.search}%`;
    params.push(term, term, term, term);
  }
  if (filters.classification) {
    clauses.push("v.classification = ?");
    params.push(filters.classification);
  }
  if (filters.medicine) {
    clauses.push(
      "v.matched_name = ? AND NOT EXISTS (SELECT 1 FROM verification_annotations a WHERE a.request_id = v.id AND a.reverted_at IS NULL)"
    );
    params.push(filters.medicine);
  }
  if (filters.from) {
    clauses.push("date(v.created_at) >= date(?)");
    params.push(filters.from);
  }
  if (filters.to) {
    clauses.push("date(v.created_at) <= date(?)");
    params.push(filters.to);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await all<{
    id: number;
    public_id: string;
    created_at: string;
    classification: Classification;
    evidence_level: string | null;
    matched_name: string | null;
    has_annotation: boolean;
    summary: string;
    input_json: string;
    user_name: string | null;
    report_number: string | null;
  }>(
    `SELECT v.id, v.public_id, v.created_at, v.classification, v.evidence_level, v.matched_name, v.summary, v.input_json,
            EXISTS (SELECT 1 FROM verification_annotations a WHERE a.request_id = v.id AND a.reverted_at IS NULL) AS has_annotation,
            u.name AS user_name, r.report_number
       FROM verification_requests v
       LEFT JOIN users u ON u.id = v.user_id
       LEFT JOIN reports r ON r.request_id = v.id
       ${where}
       ORDER BY v.id DESC LIMIT ? OFFSET ?`,
    ...params,
    filters.limit,
    filters.offset
  );
  const total = await one<{ count: number }>(
    `SELECT COUNT(*) AS count FROM verification_requests v ${where}`,
    ...params
  );
  return {
    rows: rows.map((row) => ({ ...row, matched_name: row.has_annotation ? null : row.matched_name })),
    total: Number(total?.count ?? 0),
  };
}
