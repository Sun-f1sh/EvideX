import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { can } from "@/lib/permissions";
import { verificationDetail } from "@/lib/verification/service";
import { VerificationResultView, type ResultAlert, type ResultModel } from "@/components/app/VerificationResultView";
import { Badge } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import type { EvidenceLevelLabel } from "@/lib/format";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Evidence report" };

type Params = Promise<{ id: string }>;

export default async function ReportDetailPage({ params }: { params: Params }) {
  const { id } = await params;
  const user = await getSessionUser();
  const report = await one<{ id: number; report_number: string; request_id: number; user_id: number | null; generated_at: string; title: string }>(
    "SELECT id, report_number, request_id, user_id, generated_at, title FROM reports WHERE id = ?",
    Number(id)
  );
  if (!report) notFound();
  if (user && report.user_id !== user.id && !can(user.roleKey, "reports.read_all")) notFound();

  const detail = await verificationDetail(report.request_id);
  if (!detail) notFound();

  const alerts: ResultAlert[] = detail.alerts.map((alert) => ({
    id: alert.id,
    title: alert.title,
    authority: alert.authority,
    severity: alert.severity,
    publicationDate: alert.publicationDate,
    verificationLevel: alert.verificationLevel,
    batchNumber: alert.batchNumber,
    externalRef: alert.externalRef,
    scope: alert.scope,
    retrievedAt: alert.retrievedAt,
    summary: alert.summary,
  }));

  const model: ResultModel = {
    classification: detail.classification,
    evidenceLevel: detail.evidenceLevel as EvidenceLevelLabel,
    engineVersion: detail.engineVersion,
    isLegacy: detail.isLegacy,
    matchedName: detail.annotations.length ? null : detail.matchedName,
    summary: detail.summary,
    limitations: detail.limitations,
    findings: detail.findings,
    sources: detail.sources,
    alerts,
    alertReviews: detail.alertReviews,
    demonstrationAlerts: detail.demonstrationAlerts,
    missingInformation: detail.missingInformation,
    uncertainty: detail.uncertainty,
    nextSteps: detail.nextSteps,
    expired: detail.findings.some((finding) => finding.field === "expiresOn" && finding.status === "conflict"),
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/app/reports" className="inline-flex items-center gap-1 text-[11px] text-warm-grey hover:text-ink">
            <Icon name="chevronLeft" size={12} /> Reports
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-[26px] leading-tight text-ink">{report.report_number}</h1>
            <Badge tone="neutral">Evidence report</Badge>
          </div>
          <p className="mt-1 text-[11.5px] text-warm-grey">
            Generated {formatDateTime(report.generated_at)} · request <span className="font-mono">{detail.publicId}</span>
            {detail.userName ? ` · ${detail.userName}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/reports/${report.id}/pdf`} className="btn btn-ink btn-sm">
            <Icon name="download" size={13} /> Download PDF
          </a>
          <a href={`/api/reports/${report.id}/csv`} className="btn btn-outline btn-sm">
            <Icon name="file" size={13} /> CSV
          </a>
        </div>
      </div>

      <div className="rounded border border-sand bg-paper px-4 py-2.5 text-[10.5px] leading-relaxed text-warm-grey">
        This report is an evidence summary generated from stored records. It is not an authenticity certificate and states its
        limitations explicitly. The PDF export preserves the same content with report numbering and page footers.
      </div>

      {detail.annotations.length ? (
        <div className="rounded border border-gold/40 bg-[#F7EFDE] px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Audit annotation</p>
          {detail.annotations.map((annotation) => (
            <div key={annotation.code} className="mt-1.5">
              <p className="text-[10.5px] leading-relaxed text-ink-deep">{annotation.note}</p>
              <p className="mt-1 font-mono text-[9px] text-warm-grey">
                stored candidate: {annotation.previousValue ?? "unknown"} · {annotation.code}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      <VerificationResultView
        result={model}
        requestId={detail.id}
        publicId={detail.publicId}
        reportNumber={report.report_number}
        reportId={report.id}
      />
    </div>
  );
}
