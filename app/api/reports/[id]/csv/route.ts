import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { csvResponse, toCsv } from "@/lib/reports/csv";
import { verificationDetail } from "@/lib/verification/service";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export const GET = route<Context>(async (_request, context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const report = await one<{ report_number: string; request_id: number; user_id: number | null }>(
    "SELECT report_number, request_id, user_id FROM reports WHERE id = ?",
    Number(id)
  );
  if (!report) throw new ApiError(404, "Report not found.", "not_found");
  if (report.user_id !== user.id && !can(user.roleKey, "reports.read_all")) {
    throw new ApiError(403, "You do not have access to this report.", "forbidden");
  }

  const detail = await verificationDetail(report.request_id);
  if (!detail) throw new ApiError(404, "The verification behind this report no longer exists.", "not_found");

  const rows = detail.findings.map((finding) => ({
    report_number: report.report_number,
    request_id: detail.publicId,
    generated_at: detail.createdAt,
    classification: detail.classification,
    evidence_level: detail.evidenceLevel,
    engine_version: detail.engineVersion,
    medicine: detail.input.name ?? "",
    batch: detail.input.batchNumber ?? "",
    field: finding.label,
    submitted: finding.submitted ?? "",
    reference: finding.matched ?? "",
    status: finding.status,
    severity: finding.severity,
    explanation: finding.explanation,
    source: finding.source ?? "",
    limitations: detail.limitations,
  }));

  const csv = toCsv(
    [
      { key: "report_number", label: "Report number" },
      { key: "request_id", label: "Request ID" },
      { key: "generated_at", label: "Generated at" },
      { key: "classification", label: "Classification" },
      { key: "evidence_level", label: "Evidence level" },
      { key: "engine_version", label: "Engine version" },
      { key: "medicine", label: "Medicine" },
      { key: "batch", label: "Batch" },
      { key: "field", label: "Field" },
      { key: "submitted", label: "Submitted" },
      { key: "reference", label: "Reference" },
      { key: "status", label: "Field status" },
      { key: "severity", label: "Severity" },
      { key: "explanation", label: "Explanation" },
      { key: "source", label: "Source" },
      { key: "limitations", label: "Limitations" },
    ],
    rows
  );

  return csvResponse(`${report.report_number}.csv`, csv);
});
