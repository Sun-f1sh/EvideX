import { route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { all } from "@/lib/db";
import { csvResponse, toCsv } from "@/lib/reports/csv";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  const user = await requirePermission("medicines.read");
  const params = new URL(request.url).searchParams;
  const includeArchived = params.get("includeArchived") === "1" && ["admin", "super_admin"].includes(user.roleKey);

  const rows = await all<Record<string, unknown>>(
    `SELECT m.name, m.brand, m.composition, m.strength, m.dosage_form, man.name AS manufacturer,
            (SELECT number FROM licences l WHERE l.manufacturer_id = m.manufacturer_id ORDER BY l.id LIMIT 1) AS licence,
            m.category, m.record_type, m.status, ds.name AS source, m.source_ref, m.completeness,
            (SELECT group_concat(b.batch_number, '; ') FROM batches b WHERE b.medicine_id = m.id) AS batches,
            m.updated_at
       FROM medicines m LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
       LEFT JOIN data_sources ds ON ds.id = m.data_source_id
      ${includeArchived ? "" : "WHERE m.status = 'active'"}
      ORDER BY m.name COLLATE NOCASE`
  );

  const csv = toCsv(
    [
      { key: "name", label: "name" },
      { key: "brand", label: "brand" },
      { key: "composition", label: "composition" },
      { key: "strength", label: "strength" },
      { key: "dosage_form", label: "dosage_form" },
      { key: "manufacturer", label: "manufacturer" },
      { key: "licence", label: "licence" },
      { key: "category", label: "category" },
      { key: "record_type", label: "record_type" },
      { key: "status", label: "status" },
      { key: "source", label: "source" },
      { key: "source_ref", label: "source_ref" },
      { key: "batches", label: "batch_numbers" },
      { key: "completeness", label: "completeness" },
      { key: "updated_at", label: "updated_at" },
    ],
    rows
  );

  return csvResponse(`evidex-medicines-${new Date().toISOString().slice(0, 10)}.csv`, csv);
});
