import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { one } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { createMedicine } from "@/lib/medicines";
import { parseCsv } from "@/lib/reports/csv";
import { normalizeName } from "@/lib/verification/text";
import { z } from "zod";

export const runtime = "nodejs";

const importSchema = z.object({ csv: z.string().min(10, "Paste a CSV file with a header row.").max(2_000_000) });

const FIELD_MAP: Record<string, string> = {
  name: "name",
  medicine: "name",
  "medicine name": "name",
  brand: "brand",
  composition: "composition",
  strength: "strength",
  "dosage form": "dosageForm",
  dosage_form: "dosageForm",
  manufacturer: "manufacturerName",
  licence: "licenceNumber",
  licence_number: "licenceNumber",
  category: "category",
  record_type: "recordType",
  status: "status",
  source_url: "sourceUrl",
  source_reference: "sourceReference",
  description: "description",
  batches: "batches",
  batch_numbers: "batches",
};

export const POST = route(async (request) => {
  const user = await requirePermission("medicines.write");
  const body = await parseBody(request, importSchema);
  const rows = parseCsv(body.csv);
  if (rows.length < 2) throw new ApiError(422, "The CSV must include a header row and at least one record.", "empty_import");
  if (rows.length > 501) throw new ApiError(422, "Import a maximum of 500 records per file.", "import_too_large");

  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const mapped = header.map((cell) => FIELD_MAP[cell] ?? null);
  if (!mapped.includes("name")) {
    throw new ApiError(422, "The CSV must include a 'name' column.", "missing_name_column");
  }

  let created = 0;
  let skipped = 0;
  const errors: Array<{ row: number; message: string }> = [];

  for (let index = 1; index < rows.length; index += 1) {
    const cells = rows[index];
    const record: Record<string, string> = {};
    header.forEach((_, column) => {
      const key = mapped[column];
      if (key) record[key] = (cells[column] ?? "").trim();
    });

    const name = record.name?.trim();
    if (!name || name.length < 2) {
      errors.push({ row: index + 1, message: "Missing medicine name." });
      continue;
    }
    const recordType = record.recordType && ["official", "licensed", "simulated", "user_submitted"].includes(record.recordType)
      ? (record.recordType as "official" | "licensed" | "simulated" | "user_submitted")
      : "simulated";
    const status = record.status === "archived" ? "archived" : "active";

    const duplicate = await one<{ id: number }>(
      `SELECT m.id FROM medicines m LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
        WHERE m.status = 'active' AND m.normalized_name = ?
          AND (? IS NULL OR man.name IS NULL OR lower(man.name) = lower(?)) LIMIT 1`,
      normalizeName(name),
      record.manufacturerName ?? null,
      record.manufacturerName ?? null
    );
    if (duplicate) {
      skipped += 1;
      errors.push({ row: index + 1, message: `Duplicate of existing record #${duplicate.id} — skipped.` });
      continue;
    }

    try {
      await createMedicine(
        {
          name,
          brand: record.brand || undefined,
          composition: record.composition || undefined,
          strength: record.strength || undefined,
          dosageForm: record.dosageForm || undefined,
          manufacturerName: record.manufacturerName || undefined,
          licenceNumber: record.licenceNumber || undefined,
          category: record.category || undefined,
          description: record.description || undefined,
          recordType,
          status,
          sourceUrl: record.sourceUrl || undefined,
          sourceReference: record.sourceReference || undefined,
          batches: record.batches
            ? record.batches
                .split(/[;|]/)
                .map((value) => value.trim())
                .filter(Boolean)
                .slice(0, 40)
                .map((batchNumber) => ({ batchNumber }))
            : [],
        },
        user.id
      );
      created += 1;
    } catch (error) {
      errors.push({ row: index + 1, message: (error as Error).message });
    }
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "medicine.imported",
    entityType: "medicine",
    entityId: null,
    metadata: { created, skipped, failed: errors.length, source: "csv" },
    ip: clientIp(request),
  });

  return json({ created, skipped, failed: errors.length, errors: errors.slice(0, 50) }, 201);
});
