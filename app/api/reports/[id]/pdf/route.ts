import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getConfig, one } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { buildReportPdf } from "@/lib/reports/pdf";
import { verificationDetail } from "@/lib/verification/service";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export const GET = route<Context>(async (_request, context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const report = await one<{ id: number; report_number: string; request_id: number; user_id: number | null }>(
    "SELECT id, report_number, request_id, user_id FROM reports WHERE id = ?",
    Number(id)
  );
  if (!report) throw new ApiError(404, "Report not found.", "not_found");

  const owns = report.user_id === user.id;
  if (!owns && !can(user.roleKey, "reports.read_all")) {
    throw new ApiError(403, "You do not have access to this report.", "forbidden");
  }

  const detail = await verificationDetail(report.request_id);
  if (!detail) throw new ApiError(404, "The verification behind this report no longer exists.", "not_found");

  const footer = await getConfig<{ reportFooter: string }>("export.settings", {
    reportFooter: "EvideX verification reports are evidence summaries, not authentication certificates.",
  });

  const pdf = await buildReportPdf(detail, {
    userName: detail.userName ?? user.name,
    footerNote: footer.reportFooter,
  });

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${report.report_number}.pdf"`,
      "Cache-Control": "no-store",
      "Content-Length": String(pdf.byteLength),
    },
  });
});
