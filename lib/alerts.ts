import { all, one, run } from "./db";
import type { z } from "zod";
import type { alertSchema } from "./validation";

export interface AlertRow {
  id: number;
  title: string;
  alert_type: string;
  medicine_id: number | null;
  medicine_name: string;
  batch_number: string | null;
  manufacturer_name: string | null;
  authority: string;
  publication_date: string | null;
  severity: string;
  source_url: string | null;
  external_ref: string | null;
  status: string;
  verification_level: string;
  summary: string;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
  source_name: string | null;
  source_key: string | null;
}

export interface AlertSearchParams {
  q?: string;
  type?: string;
  severity?: string;
  status?: string;
  level?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
  includeAllStatuses?: boolean;
}

const BASE_SELECT = `SELECT a.id, a.title, a.alert_type, a.medicine_id, a.medicine_name, a.batch_number, a.manufacturer_name,
    a.authority, a.publication_date, a.severity, a.source_url, a.external_ref, a.status, a.verification_level, a.summary,
    a.last_checked_at, a.created_at, a.updated_at, ds.name AS source_name, ds.key AS source_key
  FROM regulatory_alerts a LEFT JOIN data_sources ds ON ds.id = a.data_source_id`;

export async function searchAlerts(params: AlertSearchParams) {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, params.pageSize ?? 20));
  const clauses: string[] = [];
  const bindings: Array<string | number> = [];

  if (params.includeAllStatuses) {
    if (params.status && params.status !== "all") {
      clauses.push("a.status = ?");
      bindings.push(params.status);
    }
  } else {
    clauses.push("a.status = 'active'");
  }
  if (params.q?.trim()) {
    clauses.push("(a.title LIKE ? OR a.medicine_name LIKE ? OR a.batch_number LIKE ? OR a.manufacturer_name LIKE ? OR a.authority LIKE ?)");
    const term = `%${params.q.trim()}%`;
    bindings.push(term, term, term, term, term);
  }
  if (params.type && params.type !== "all") {
    clauses.push("a.alert_type = ?");
    bindings.push(params.type);
  }
  if (params.severity && params.severity !== "all") {
    clauses.push("a.severity = ?");
    bindings.push(params.severity);
  }
  if (params.level && params.level !== "all") {
    clauses.push("a.verification_level = ?");
    bindings.push(params.level);
  }
  if (params.from) {
    clauses.push("date(a.publication_date) >= date(?)");
    bindings.push(params.from);
  }
  if (params.to) {
    clauses.push("date(a.publication_date) <= date(?)");
    bindings.push(params.to);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await all<AlertRow>(
    `${BASE_SELECT} ${where} ORDER BY a.publication_date DESC, a.id DESC LIMIT ? OFFSET ?`,
    ...bindings,
    pageSize,
    (page - 1) * pageSize
  );
  const total = await one<{ count: number }>(`SELECT COUNT(*) AS count FROM regulatory_alerts a ${where}`, ...bindings);
  return { rows, total: Number(total?.count ?? 0), page, pageSize };
}

export async function alertDetail(id: number): Promise<AlertRow | null> {
  return (await one<AlertRow>(`${BASE_SELECT} WHERE a.id = ?`, id)) ?? null;
}

export async function alertStats() {
  return await one<{ total: number; active: number; official: number; simulated: number; adminEntered: number; draft: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN verification_level = 'official_source' THEN 1 ELSE 0 END) AS official,
            SUM(CASE WHEN verification_level = 'simulated' THEN 1 ELSE 0 END) AS simulated,
            SUM(CASE WHEN verification_level = 'admin_entered' THEN 1 ELSE 0 END) AS adminEntered,
            SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft
       FROM regulatory_alerts`
  );
}

export type AlertInput = z.infer<typeof alertSchema>;

async function linkMedicine(name: string, manufacturerName: string | null): Promise<{ medicineId: number | null; manufacturerId: number | null }> {
  const medicine = await one<{ id: number; manufacturer_id: number | null }>(
    "SELECT id, manufacturer_id FROM medicines WHERE status = 'active' AND (lower(name) = lower(?) OR lower(brand) = lower(?)) ORDER BY id LIMIT 1",
    name,
    name
  );
  let manufacturerId = medicine?.manufacturer_id ?? null;
  if (!manufacturerId && manufacturerName) {
    manufacturerId =
      (await one<{ id: number }>("SELECT id FROM manufacturers WHERE normalized_name = ?", manufacturerName.toLowerCase().trim()))?.id ?? null;
  }
  return { medicineId: medicine?.id ?? null, manufacturerId };
}

export async function createAlert(input: AlertInput, actorId: number): Promise<number> {
  const link = await linkMedicine(input.medicineName, input.manufacturerName ?? null);
  const scope = input.scope ?? (input.batchNumber ? "batch" : input.alertType === "manufacturer_notice" ? "manufacturer" : "product");
  return (await run(
    `INSERT INTO regulatory_alerts
      (title, alert_type, medicine_id, medicine_name, batch_number, manufacturer_id, manufacturer_name, authority,
       publication_date, scope, severity, source_url, external_ref, status, verification_level, summary, retrieved_at, last_checked_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'admin_entered', ?, datetime('now'), datetime('now'), ?)`,
    input.title,
    input.alertType,
    link.medicineId,
    input.medicineName,
    input.batchNumber ?? null,
    link.manufacturerId,
    input.manufacturerName ?? null,
    input.authority,
    input.publicationDate ?? null,
    scope,
    input.severity,
    input.sourceUrl,
    input.status,
    input.summary,
    actorId
  )).lastInsertRowid;
}

export async function updateAlert(id: number, input: Partial<AlertInput>): Promise<void> {
  const current = await one<AlertRow>(`${BASE_SELECT} WHERE a.id = ?`, id);
  if (!current) return;
  const medicineName = input.medicineName ?? current.medicine_name;
  const scope =
    input.scope ??
    ((input.batchNumber ?? current.batch_number)
      ? "batch"
      : (input.alertType ?? current.alert_type) === "manufacturer_notice"
        ? "manufacturer"
        : "product");
  const link = input.medicineName || input.manufacturerName ? await linkMedicine(medicineName, input.manufacturerName ?? current.manufacturer_name) : null;

  await run(
    `UPDATE regulatory_alerts SET title = ?, alert_type = ?, medicine_id = ?, medicine_name = ?, batch_number = ?,
            manufacturer_id = ?, manufacturer_name = ?, authority = ?, publication_date = ?, scope = ?, severity = ?, source_url = ?,
            status = ?, summary = ?, retrieved_at = datetime('now'), updated_at = datetime('now'), last_checked_at = datetime('now')
      WHERE id = ? AND verification_level != 'official_source'`,
    input.title ?? current.title,
    input.alertType ?? current.alert_type,
    link ? link.medicineId : current.medicine_id,
    medicineName,
    input.batchNumber ?? current.batch_number,
    link ? link.manufacturerId : null,
    input.manufacturerName ?? current.manufacturer_name,
    input.authority ?? current.authority,
    input.publicationDate ?? current.publication_date,
    scope,
    input.severity ?? current.severity,
    input.sourceUrl ?? current.source_url,
    input.status ?? current.status,
    input.summary ?? current.summary,
    id
  );
}

export async function archiveAlert(id: number): Promise<void> {
  await run("UPDATE regulatory_alerts SET status = 'archived', updated_at = datetime('now') WHERE id = ?", id);
}

export async function setAlertStatus(id: number, status: "draft" | "active" | "archived"): Promise<void> {
  await run("UPDATE regulatory_alerts SET status = ?, updated_at = datetime('now') WHERE id = ?", status, id);
}
