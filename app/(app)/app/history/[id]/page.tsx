import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { canReadVerification, verificationDetail } from "@/lib/verification/service";
import { VerificationResultView, type ResultAlert, type ResultModel } from "@/components/app/VerificationResultView";
import { Badge, Card, CardHeader, EmptyState, KeyValue } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { EVIDENCE_LEVEL_META, formatDateTime, type EvidenceLevelLabel } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verification record" };

type Params = Promise<{ id: string }>;

export default async function HistoryDetailPage({ params }: { params: Params }) {
  const { id } = await params;
  const user = await getSessionUser();
  const detail = await verificationDetail(Number(id));
  if (!detail) notFound();
  if (user && !canReadVerification(user, detail.userId)) {
    throw new ApiError(403, "You do not have access to this verification.", "forbidden");
  }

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

  const submitted = Object.entries({
    "Medicine name": detail.input.name,
    Brand: detail.input.brand,
    Composition: detail.input.composition,
    Strength: detail.input.strength,
    "Dosage form": detail.input.dosageForm,
    Manufacturer: detail.input.manufacturer,
    "Batch number": detail.input.batchNumber,
    "Manufacturing date": detail.input.manufacturedOn,
    "Expiry date": detail.input.expiresOn,
    "Licence number": detail.input.licenceNumber,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/app/history" className="inline-flex items-center gap-1 text-[11px] text-warm-grey hover:text-ink">
            <Icon name="chevronLeft" size={12} /> Verification history
          </Link>
          <h1 className="mt-2 font-serif text-[28px] leading-tight text-ink">
            {detail.input.name || detail.input.batchNumber || "Verification record"}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-warm-grey">
            <span className="font-mono">{detail.publicId}</span>
            <span>·</span>
            <span>{formatDateTime(detail.createdAt)}</span>
            {detail.userName ? <span>· requested by {detail.userName}</span> : null}
            <Badge tone={detail.input.source === "smartscan" ? "warning" : "muted"}>
              {detail.input.source === "smartscan" ? "SmartScan pre-filled" : "Manual entry"}
            </Badge>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {detail.reportId ? (
            <>
              <a href={`/api/reports/${detail.reportId}/pdf`} className="btn btn-ink btn-sm">
                <Icon name="download" size={13} /> PDF report
              </a>
              <a href={`/api/reports/${detail.reportId}/csv`} className="btn btn-outline btn-sm">
                <Icon name="file" size={13} /> CSV
              </a>
            </>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-4">
          <VerificationResultView
            result={model}
            requestId={detail.id}
            publicId={detail.publicId}
            reportNumber={detail.reportNumber}
            reportId={detail.reportId}
          />
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Submitted details" description="Values exactly as entered" />
            <dl className="divide-y divide-sand/60 px-5 py-2">
              {submitted.map(([label, fieldValue]) => (
                <KeyValue key={label} label={label}>{fieldValue ?? "Not provided"}</KeyValue>
              ))}
            </dl>
          </Card>

          <Card>
            <CardHeader title="Engine metadata" />
            <dl className="divide-y divide-sand/60 px-5 py-2">
              <KeyValue label="Matched record">
                {detail.annotations.length ? "No confirmed reference" : detail.matchedName ?? "No match"}
              </KeyValue>
              <KeyValue label="Evidence level">{EVIDENCE_LEVEL_META[detail.evidenceLevel as EvidenceLevelLabel]?.label ?? "Legacy record"}</KeyValue>
              <KeyValue label="Engine">{detail.engineVersion}</KeyValue>
              <KeyValue label="Processing time">{detail.durationMs} ms</KeyValue>
              <KeyValue label="Report number" mono>{detail.reportNumber ?? "—"}</KeyValue>
            </dl>
            {detail.isLegacy ? (
              <p className="px-5 pb-3 text-[10px] leading-relaxed text-warm-grey">
                Legacy record: this check predates the evidence schema. Its stored classification is retained, but the
                alert linkage, uncertainty notes and next steps were not recorded at the time.
              </p>
            ) : null}
          </Card>

          {detail.annotations.length ? (
            <Card>
              <CardHeader title="Audit annotation" description="Historical metadata retained for traceability" />
              <div className="space-y-3 px-5 pb-4">
                {detail.annotations.map((annotation) => (
                  <div key={annotation.code} className="rounded border border-gold/40 bg-[#F7EFDE] px-3 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-warm-grey">
                      Stored candidate: {annotation.previousValue ?? "unknown"}
                    </p>
                    <p className="mt-1 text-[10.5px] leading-relaxed text-ink-deep">{annotation.note}</p>
                    <p className="mt-1 font-mono text-[9px] text-warm-grey">{annotation.code} · {annotation.createdAt}</p>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          {detail.findings.filter((finding) => finding.status === "conflict").length ? (
            <Card>
              <CardHeader title="Conflicts" description="Fields requiring manual review" />
              <ul className="divide-y divide-sand/70">
                {detail.findings
                  .filter((finding) => finding.status === "conflict")
                  .map((finding) => (
                    <li key={finding.field} className="px-4 py-2.5">
                      <p className="text-[11.5px] font-medium text-crimson">{finding.label}</p>
                      <p className="mt-0.5 text-[10.5px] leading-relaxed text-warm-grey">{finding.explanation}</p>
                    </li>
                  ))}
              </ul>
            </Card>
          ) : (
            <Card>
              <EmptyState compact icon="check" title="No field conflicts" description="No submitted field contradicted the matched reference record." />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
