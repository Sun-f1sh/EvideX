import { route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { exportRows } from "@/lib/analytics";
import { csvResponse, toCsv } from "@/lib/reports/csv";
import { rangeFromParams } from "@/lib/range";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  const user = await requirePermission("analytics.read");
  const params = new URL(request.url).searchParams;
  const { from, to } = rangeFromParams(params);
  // Rows are restricted to the actor unless they hold the read-all permission.
  const rows = (await exportRows(from, to, can(user.roleKey, "verification.read_all") ? null : user.id)).map((row) => {
    const input = JSON.parse(row.input_json) as Record<string, string | null>;
    return {
      request_id: row.public_id,
      created_at: row.created_at,
      classification: row.classification,
      evidence_level: row.evidence_level ?? "legacy",
      engine_version: row.engine_version ?? "legacy",
      matched_record: row.matched_name ?? "",
      medicine_name: input.name ?? "",
      brand: input.brand ?? "",
      batch: input.batchNumber ?? "",
      manufacturer: input.manufacturer ?? "",
      expires_on: input.expiresOn ?? "",
      summary: row.summary,
    };
  });

  const csv = toCsv(
    [
      { key: "request_id", label: "Request ID" },
      { key: "created_at", label: "Created at" },
      { key: "classification", label: "Classification" },
      { key: "evidence_level", label: "Evidence level" },
      { key: "engine_version", label: "Engine version" },
      { key: "matched_record", label: "Matched record" },
      { key: "medicine_name", label: "Submitted medicine" },
      { key: "brand", label: "Submitted brand" },
      { key: "batch", label: "Submitted batch" },
      { key: "manufacturer", label: "Submitted manufacturer" },
      { key: "expires_on", label: "Submitted expiry" },
      { key: "summary", label: "Summary" },
    ],
    rows
  );

  return csvResponse(`evidex-verifications-${from}-to-${to}.csv`, csv);
});
