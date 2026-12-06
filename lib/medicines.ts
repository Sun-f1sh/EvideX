import { all, one, run, transaction } from "./db";
import { normalizeBatch, normalizeName } from "./verification/text";
import type { z } from "zod";
import type { medicineSchema } from "./validation";

export interface MedicineRow {
  id: number;
  name: string;
  brand: string | null;
  normalized_name: string;
  composition: string | null;
  strength: string | null;
  dosage_form: string | null;
  category: string | null;
  record_type: string;
  status: string;
  description: string | null;
  source_url: string | null;
  source_ref: string | null;
  retrieved_at: string | null;
  published_at: string | null;
  last_updated_at: string | null;
  completeness: number;
  risk_note: string | null;
  created_at: string;
  updated_at: string;
  manufacturer_id: number | null;
  manufacturer_name: string | null;
  source_name: string | null;
  source_key: string | null;
  licence_number: string | null;
  batch_count: number;
}

export interface MedicineSearchParams {
  q?: string;
  recordType?: string;
  status?: string;
  source?: string;
  sort?: string;
  dir?: string;
  page?: number;
  pageSize?: number;
  includeArchived?: boolean;
}

const SORTS: Record<string, string> = {
  name: "m.name COLLATE NOCASE",
  updated: "m.updated_at",
  completeness: "m.completeness",
  manufacturer: "man.name COLLATE NOCASE",
  batches: "batch_count",
  created: "m.created_at",
};

const BASE_SELECT = `SELECT m.*, man.name AS manufacturer_name, ds.name AS source_name, ds.key AS source_key,
    (SELECT number FROM licences l WHERE l.manufacturer_id = m.manufacturer_id ORDER BY l.id LIMIT 1) AS licence_number,
    (SELECT COUNT(*) FROM batches b WHERE b.medicine_id = m.id) AS batch_count
  FROM medicines m
  LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
  LEFT JOIN data_sources ds ON ds.id = m.data_source_id`;

export async function searchMedicines(params: MedicineSearchParams) {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, params.pageSize ?? 20));
  const clauses: string[] = [];
  const bindings: Array<string | number> = [];

  if (!params.includeArchived) {
    clauses.push("m.status = 'active'");
  } else if (params.status && params.status !== "all") {
    clauses.push("m.status = ?");
    bindings.push(params.status);
  }
  if (params.recordType && params.recordType !== "all") {
    clauses.push("m.record_type = ?");
    bindings.push(params.recordType);
  }
  if (params.source && params.source !== "all") {
    clauses.push("ds.key = ?");
    bindings.push(params.source);
  }
  if (params.q && params.q.trim()) {
    clauses.push(`(m.name LIKE ? OR m.brand LIKE ? OR m.composition LIKE ? OR man.name LIKE ? OR m.source_ref LIKE ?
      OR EXISTS (SELECT 1 FROM batches b WHERE b.medicine_id = m.id AND b.batch_number LIKE ?))`);
    const term = `%${params.q.trim()}%`;
    bindings.push(term, term, term, term, term, term);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const sort = SORTS[params.sort ?? "name"] ?? SORTS.name;
  const dir = params.dir === "desc" ? "DESC" : "ASC";

  const rows = await all<MedicineRow>(
    `${BASE_SELECT} ${where} ORDER BY ${sort} ${dir}, m.id DESC LIMIT ? OFFSET ?`,
    ...bindings,
    pageSize,
    (page - 1) * pageSize
  );
  const total = await one<{ count: number }>(
    `SELECT COUNT(*) AS count FROM medicines m LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
      LEFT JOIN data_sources ds ON ds.id = m.data_source_id ${where}`,
    ...bindings
  );
  return { rows, total: Number(total?.count ?? 0), page, pageSize };
}

export async function medicineDetail(id: number): Promise<MedicineRow | null> {
  const row = await one<MedicineRow>(`${BASE_SELECT} WHERE m.id = ?`, id);
  return row ?? null;
}

export async function medicineBatches(medicineId: number) {
  return await all<{
    id: number;
    batch_number: string;
    manufactured_on: string | null;
    expires_on: string | null;
    status: string;
    notes: string | null;
    source_url: string | null;
    retrieved_at: string | null;
    created_at: string;
  }>(
    `SELECT id, batch_number, manufactured_on, expires_on, status, notes, source_url, retrieved_at, created_at
       FROM batches WHERE medicine_id = ? ORDER BY expires_on IS NULL, expires_on ASC, id`,
    medicineId
  );
}

export async function medicineAlerts(medicineId: number, name: string) {
  return await all<{
    id: number;
    title: string;
    alert_type: string;
    batch_number: string | null;
    severity: string;
    publication_date: string | null;
    verification_level: string;
    authority: string;
    source_url: string | null;
    status: string;
  }>(
    `SELECT id, title, alert_type, batch_number, severity, publication_date, verification_level, authority, source_url, status
       FROM regulatory_alerts WHERE medicine_id = ? OR medicine_name LIKE ? ORDER BY publication_date DESC LIMIT 20`,
    medicineId,
    `%${name}%`
  );
}

export async function medicineHistory(medicineId: number, limit = 8) {
  return await all<{ id: number; public_id: string; classification: string; created_at: string; evidence_level: string | null }>(
    `SELECT id, public_id, classification, created_at, evidence_level FROM verification_requests
      WHERE matched_medicine_id = ? ORDER BY id DESC LIMIT ?`,
    medicineId,
    limit
  );
}

export async function medicineSuggestions(query: string, limit = 6) {
  if (!query.trim()) return [];
  const term = `%${query.trim()}%`;
  return await all<{
    id: number;
    name: string;
    brand: string | null;
    manufacturer_name: string | null;
    record_type: string;
    composition: string | null;
    strength: string | null;
    dosage_form: string | null;
    batch_number: string | null;
  }>(
    `SELECT m.id, m.name, m.brand, m.composition, m.strength, m.dosage_form, m.record_type, man.name AS manufacturer_name,
            (SELECT b.batch_number FROM batches b WHERE b.medicine_id = m.id ORDER BY b.id LIMIT 1) AS batch_number
       FROM medicines m LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
      WHERE m.status = 'active' AND (m.name LIKE ? OR m.brand LIKE ?)
      ORDER BY CASE WHEN m.name LIKE ? THEN 0 ELSE 1 END, m.name COLLATE NOCASE
      LIMIT ?`,
    term,
    term,
    `${query.trim()}%`,
    limit
  );
}

export type MedicineInput = z.infer<typeof medicineSchema>;

function completenessOf(input: MedicineInput): number {
  const fields = [
    input.name,
    input.brand,
    input.composition,
    input.strength,
    input.dosageForm,
    input.manufacturerName,
    input.licenceNumber,
    input.category,
    input.batches?.length ? "batch" : "",
  ].filter(Boolean).length;
  return Math.round((fields / 9) * 100);
}

async function ensureManufacturer(name: string | undefined | null): Promise<number | null> {
  if (!name || !name.trim()) return null;
  await run(
    "INSERT INTO manufacturers (name, normalized_name) VALUES (?, ?) ON CONFLICT(normalized_name) DO NOTHING",
    name.trim(),
    normalizeName(name)
  );
  return (
    (await one<{ id: number }>("SELECT id FROM manufacturers WHERE normalized_name = ?", normalizeName(name)))?.id ?? null
  );
}

export async function createMedicine(input: MedicineInput, actorId: number): Promise<number> {
  return transaction(async () => {
    const manufacturerId = await ensureManufacturer(input.manufacturerName);
    const completeness = completenessOf(input);
    const inserted = await run(
      `INSERT INTO medicines
        (name, brand, normalized_name, composition, strength, dosage_form, manufacturer_id, category, record_type, status,
         description, source_url, source_ref, retrieved_at, last_updated_at, completeness, risk_note, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'), ?, ?, ?)`,
      input.name,
      input.brand ?? null,
      normalizeName(input.name),
      input.composition ?? null,
      input.strength ?? null,
      input.dosageForm ?? null,
      manufacturerId,
      input.category ?? null,
      input.recordType,
      input.status,
      input.description ?? null,
      input.sourceUrl ?? null,
      input.sourceReference ?? null,
      completeness,
      input.riskNote ?? null,
      actorId
    );
    const medicineId = inserted.lastInsertRowid;

    for (const batch of input.batches ?? []) {
      await run(
        `INSERT INTO batches (medicine_id, batch_number, normalized_batch, manufactured_on, expires_on, status, notes, retrieved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        medicineId,
        batch.batchNumber,
        normalizeBatch(batch.batchNumber),
        batch.manufacturedOn ?? null,
        batch.expiresOn ?? null,
        batch.status ?? "active",
        batch.notes ?? null
      );
    }

    if (input.licenceNumber && manufacturerId) {
      await run(
        "INSERT INTO licences (number, type, holder, manufacturer_id, authority) VALUES (?, 'Recorded licence', ?, ?, 'Administrator entry')",
        input.licenceNumber,
        input.manufacturerName ?? null,
        manufacturerId
      );
    }

    return medicineId;
  });
}

export async function updateMedicine(id: number, input: Partial<MedicineInput>, actorId: number): Promise<void> {
  await transaction(async () => {
    const current = await one<{
      name: string;
      brand: string | null;
      composition: string | null;
      strength: string | null;
      dosage_form: string | null;
      category: string | null;
      record_type: string;
      status: string;
      description: string | null;
      source_url: string | null;
      source_ref: string | null;
      risk_note: string | null;
      manufacturer_id: number | null;
      manufacturer_name: string | null;
    }>(
      `SELECT m.*, man.name AS manufacturer_name FROM medicines m LEFT JOIN manufacturers man ON man.id = m.manufacturer_id WHERE m.id = ?`,
      id
    );
    if (!current) return;

    const merged: MedicineInput = {
      name: input.name ?? current.name,
      brand: input.brand ?? current.brand ?? undefined,
      composition: input.composition ?? current.composition ?? undefined,
      strength: input.strength ?? current.strength ?? undefined,
      dosageForm: input.dosageForm ?? current.dosage_form ?? undefined,
      manufacturerName: input.manufacturerName ?? current.manufacturer_name ?? undefined,
      licenceNumber: input.licenceNumber ?? undefined,
      category: input.category ?? current.category ?? undefined,
      description: input.description ?? current.description ?? undefined,
      recordType: (input.recordType ?? current.record_type) as MedicineInput["recordType"],
      status: (input.status ?? current.status) as MedicineInput["status"],
      sourceUrl: input.sourceUrl ?? current.source_url ?? undefined,
      sourceReference: input.sourceReference ?? current.source_ref ?? undefined,
      riskNote: input.riskNote ?? current.risk_note ?? undefined,
      batches: input.batches,
    };

    const manufacturerId =
      input.manufacturerName !== undefined ? await ensureManufacturer(input.manufacturerName) : current.manufacturer_id;

    await run(
      `UPDATE medicines SET name = ?, brand = ?, normalized_name = ?, composition = ?, strength = ?, dosage_form = ?,
              manufacturer_id = ?, category = ?, record_type = ?, status = ?, description = ?, source_url = ?, source_ref = ?,
              completeness = ?, risk_note = ?, last_updated_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?`,
      merged.name,
      merged.brand ?? null,
      normalizeName(merged.name),
      merged.composition ?? null,
      merged.strength ?? null,
      merged.dosageForm ?? null,
      manufacturerId,
      merged.category ?? null,
      merged.recordType,
      merged.status,
      merged.description ?? null,
      merged.sourceUrl ?? null,
      merged.sourceReference ?? null,
      completenessOf(merged),
      merged.riskNote ?? null,
      id
    );

    for (const batch of input.batches ?? []) {
      const existing = await one<{ id: number }>(
        "SELECT id FROM batches WHERE medicine_id = ? AND normalized_batch = ?",
        id,
        normalizeBatch(batch.batchNumber)
      );
      if (existing) {
        await run(
          `UPDATE batches SET batch_number = ?, manufactured_on = ?, expires_on = ?, status = ?, notes = ?, updated_at = datetime('now')
            WHERE id = ?`,
          batch.batchNumber,
          batch.manufacturedOn ?? null,
          batch.expiresOn ?? null,
          batch.status ?? "active",
          batch.notes ?? null,
          existing.id
        );
      } else {
        await run(
          `INSERT INTO batches (medicine_id, batch_number, normalized_batch, manufactured_on, expires_on, status, notes, retrieved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
          id,
          batch.batchNumber,
          normalizeBatch(batch.batchNumber),
          batch.manufacturedOn ?? null,
          batch.expiresOn ?? null,
          batch.status ?? "active",
          batch.notes ?? null
        );
      }
    }

    if (merged.licenceNumber && manufacturerId) {
      const licence = await one<{ id: number }>("SELECT id FROM licences WHERE manufacturer_id = ? ORDER BY id LIMIT 1", manufacturerId);
      if (licence) await run("UPDATE licences SET number = ? WHERE id = ?", merged.licenceNumber, licence.id);
      else
        await run(
          "INSERT INTO licences (number, type, holder, manufacturer_id, authority) VALUES (?, 'Recorded licence', ?, ?, 'Administrator entry')",
          merged.licenceNumber,
          merged.manufacturerName ?? null,
          manufacturerId
        );
    }

    await run("UPDATE medicines SET created_by = COALESCE(created_by, ?) WHERE id = ?", actorId, id);
  });
}

export async function archiveMedicine(id: number): Promise<void> {
  await run("UPDATE medicines SET status = 'archived', updated_at = datetime('now') WHERE id = ?", id);
}

export async function batchByNumber(medicineId: number, batchNumber: string) {
  return await one<{ id: number; batch_number: string; expires_on: string | null }>(
    "SELECT id, batch_number, expires_on FROM batches WHERE medicine_id = ? AND normalized_batch = ?",
    medicineId,
    normalizeBatch(batchNumber)
  );
}

export async function countMedicines(): Promise<{ total: number; archived: number }> {
  const row = await one<{ total: number; archived: number }>(
    "SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'archived' THEN 1 ELSE 0 END) AS archived FROM medicines"
  );
  return { total: Number(row?.total ?? 0), archived: Number(row?.archived ?? 0) };
}
