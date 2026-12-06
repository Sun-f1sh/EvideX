import Link from "next/link";
import { Badge, Card, type Tone } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import {
  CLASSIFICATION_META,
  EVIDENCE_LEVEL_META,
  FIELD_STATUS_META,
  formatDate,
  type Classification,
  type EvidenceLevelLabel,
} from "@/lib/format";
import { cx } from "@/lib/shell";

export interface ResultFinding {
  field: string;
  label: string;
  submitted: string | null;
  matched: string | null;
  status: string;
  severity: string;
  explanation: string;
  source: string | null;
}

export interface ResultSource {
  name: string;
  kind: string;
  url: string | null;
  reference: string | null;
  retrievedAt: string | null;
  note: string | null;
}

export interface ResultAlert {
  id: number;
  title: string;
  authority: string;
  severity: string;
  publicationDate?: string | null;
  publication_date?: string | null;
  verificationLevel?: string;
  verification_level?: string;
  batchNumber?: string | null;
  externalRef?: string | null;
  scope?: string | null;
  retrievedAt?: string | null;
  summary?: string | null;
  sourceUrl?: string | null;
}

export interface ResultReview {
  alertId: number;
  title: string;
  authority: string;
  publicationDate: string | null;
  scope: string;
  official: boolean;
  reason: string;
  detail: string;
  sourceUrl: string | null;
  externalRef: string | null;
}

export interface ResultModel {
  classification: Classification;
  evidenceLevel: EvidenceLevelLabel;
  engineVersion?: string;
  isLegacy?: boolean;
  matchedName: string | null;
  summary: string;
  limitations: string;
  findings: ResultFinding[];
  sources: ResultSource[];
  alerts: ResultAlert[];
  alertReviews?: ResultReview[];
  demonstrationAlerts?: ResultAlert[];
  missingInformation?: string[];
  uncertainty?: string[];
  nextSteps?: string[];
  expired?: boolean;
}

const SEVERITY_TONE: Record<string, Tone> = { critical: "critical", high: "critical", medium: "warning", low: "neutral" };

export function ClassificationBanner({
  classification,
  evidenceLevel,
}: {
  classification: Classification;
  evidenceLevel: EvidenceLevelLabel;
}) {
  const meta = CLASSIFICATION_META[classification];
  const evidence = EVIDENCE_LEVEL_META[evidenceLevel] ?? EVIDENCE_LEVEL_META.legacy;
  return (
    <div
      className={cx(
        "rounded border p-4",
        meta.tone === "critical" && "border-crimson/25 bg-crimson-muted/60",
        meta.tone === "warning" && "border-gold/40 bg-[#F7EFDE]",
        meta.tone === "positive" && "border-olive/25 bg-[#EDF1E8]",
        meta.tone === "neutral" && "border-sand bg-parchment",
        meta.tone === "muted" && "border-sand bg-parchment-light"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Outcome</p>
          <p className="mt-1 font-serif text-[22px] leading-tight text-ink">{meta.label}</p>
          <p className="mt-1 max-w-xl text-[11.5px] leading-relaxed text-ink-deep/75">{meta.description}</p>
        </div>
        <div className="max-w-[240px] text-right">
          <p className="text-[10px] uppercase tracking-[0.12em] text-warm-grey">Evidence level</p>
          <p className="mt-1 font-serif text-[17px] leading-tight text-ink">{evidence.label}</p>
          <Badge tone={evidence.tone}>{evidence.short}</Badge>
          <p className="mt-1.5 text-[9.5px] leading-relaxed text-warm-grey">{evidence.description}</p>
        </div>
      </div>
    </div>
  );
}

function Bullets({ title, items, tone }: { title: string; items: string[]; tone: "neutral" | "warning" }) {
  if (!items.length) return null;
  return (
    <Card>
      <div className="border-b border-sand px-4 py-3">
        <p
          className={cx(
            "text-[10px] font-semibold uppercase tracking-[0.12em]",
            tone === "warning" ? "text-crimson" : "text-warm-grey"
          )}
        >
          {title}
        </p>
      </div>
      <ul className="divide-y divide-sand/60">
        {items.map((item) => (
          <li key={item} className="flex gap-2 px-4 py-2.5 text-[11.5px] leading-relaxed text-ink-deep/85">
            <Icon name={tone === "warning" ? "info" : "check"} size={12} className="mt-0.5 shrink-0 text-gold" />
            {item}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function VerificationResultView({
  result,
  requestId,
  publicId,
  reportNumber,
  reportId,
  compact,
}: {
  result: ResultModel;
  requestId?: number;
  publicId?: string;
  reportNumber?: string | null;
  reportId?: number | null;
  compact?: boolean;
}) {
  const meta = CLASSIFICATION_META[result.classification];
  const reviews = result.alertReviews ?? [];
  const demonstrations = result.demonstrationAlerts ?? [];

  return (
    <div className="space-y-4">
      <ClassificationBanner classification={result.classification} evidenceLevel={result.evidenceLevel} />

      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">What was found</p>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-deep">{result.summary}</p>
          </div>
          <div className="text-right text-[10.5px] text-warm-grey">
            <p>{result.matchedName ? `Reference: ${result.matchedName}` : "No reference record matched"}</p>
            {result.engineVersion ? <p className="mt-0.5 font-mono text-[9px]">{result.engineVersion}</p> : null}
            {result.expired ? (
              <p className="mt-1 inline-flex items-center gap-1 text-crimson">
                <Icon name="warning" size={12} /> Expired
              </p>
            ) : null}
          </div>
        </div>
        {requestId ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-sand pt-3">
            <span className="tnum font-mono text-[10px] text-warm-grey">{publicId ?? `#${requestId}`}</span>
            {reportNumber ? <Badge tone="neutral">{reportNumber}</Badge> : null}
            <div className="ml-auto flex flex-wrap gap-2">
              {reportId ? (
                <>
                  <a href={`/api/reports/${reportId}/pdf`} className="btn btn-outline btn-sm">
                    <Icon name="download" size={13} /> PDF
                  </a>
                  <a href={`/api/reports/${reportId}/csv`} className="btn btn-outline btn-sm">
                    <Icon name="file" size={13} /> CSV
                  </a>
                </>
              ) : null}
              {requestId ? (
                <Link href={`/app/history/${requestId}`} className="btn btn-ink btn-sm">
                  Open full record
                  <Icon name="arrowRight" size={13} />
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </Card>

      <Card>
        <div className="flex items-center justify-between border-b border-sand px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Field comparison</p>
          <span className="text-[10px] text-warm-grey">
            {result.findings.filter((finding) => finding.status === "match").length} matched ·{" "}
            {result.findings.filter((finding) => finding.status === "conflict").length} conflicting
          </span>
        </div>
        <ul className="divide-y divide-sand/70">
          {result.findings.map((finding) => {
            const statusMeta = FIELD_STATUS_META[finding.status] ?? FIELD_STATUS_META.unknown;
            return (
              <li key={finding.field} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] font-medium text-ink">{finding.label}</p>
                  <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                </div>
                <div className="mt-1.5 grid gap-1 text-[11px] sm:grid-cols-2 sm:gap-4">
                  <p className="text-ink-deep/80">
                    <span className="text-warm-grey">Submitted: </span>
                    {finding.submitted ?? "—"}
                  </p>
                  <p className="text-ink-deep/80">
                    <span className="text-warm-grey">Reference: </span>
                    {finding.matched ?? "—"}
                  </p>
                </div>
                {!compact ? <p className="mt-1 text-[10.5px] leading-relaxed text-warm-grey">{finding.explanation}</p> : null}
              </li>
            );
          })}
        </ul>
      </Card>

      {result.alerts.length ? (
        <Card>
          <div className="border-b border-sand px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-crimson">Applicable alerts</p>
          </div>
          <ul className="divide-y divide-sand/70">
            {result.alerts.map((alert) => {
              const level = alert.verificationLevel ?? alert.verification_level ?? "admin_entered";
              return (
                <li key={alert.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={SEVERITY_TONE[alert.severity] ?? "neutral"}>{alert.severity}</Badge>
                    <Badge tone={level === "official_source" ? "positive" : "warning"}>
                      {level === "official_source" ? "Official source" : "Administrator entered"}
                    </Badge>
                    {alert.scope ? <Badge tone="neutral">{alert.scope} scope</Badge> : null}
                    {alert.batchNumber ? <span className="font-mono text-[10px] text-warm-grey">batch {alert.batchNumber}</span> : null}
                  </div>
                  <p className="mt-1.5 text-[12px] text-ink">{alert.title}</p>
                  <p className="mt-0.5 text-[10.5px] text-warm-grey">
                    {alert.authority} · published {formatDate(alert.publicationDate ?? alert.publication_date)}
                    {alert.retrievedAt ? ` · retrieved ${formatDate(alert.retrievedAt)}` : ""}
                    {alert.externalRef ? ` · ref ${alert.externalRef}` : ""}
                  </p>
                  {alert.summary ? <p className="mt-1 text-[10.5px] leading-relaxed text-ink-deep/75">{alert.summary}</p> : null}
                  {alert.sourceUrl ? (
                    <a
                      href={alert.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="mt-1 inline-flex items-center gap-1 text-[9.5px] text-ink underline decoration-sand underline-offset-2"
                    >
                      Source record <Icon name="external" size={9} />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {reviews.length ? (
        <Card>
          <div className="border-b border-sand px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">
              Alerts reviewed but not applied
            </p>
          </div>
          <ul className="divide-y divide-sand/60">
            {reviews.map((review) => (
              <li key={`${review.alertId}-${review.reason}`} className="px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={review.official ? "warning" : "muted"}>{review.reason}</Badge>
                  <span className="text-[10px] text-warm-grey">{review.authority}</span>
                  {review.externalRef ? <span className="font-mono text-[9px] text-warm-grey">{review.externalRef}</span> : null}
                </div>
                <p className="mt-1 text-[11.5px] text-ink">{review.title}</p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-warm-grey">{review.detail}</p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {demonstrations.length ? (
        <Card>
          <div className="border-b border-sand px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">
              Simulated demonstration alerts — excluded from the result
            </p>
          </div>
          <ul className="divide-y divide-sand/60">
            {demonstrations.map((alert) => (
              <li key={alert.id} className="px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="muted">Simulated</Badge>
                  <span className="text-[10px] text-warm-grey">{alert.authority}</span>
                </div>
                <p className="mt-1 text-[11.5px] text-ink">{alert.title}</p>
                <p className="mt-0.5 text-[10.5px] text-warm-grey">
                  Demonstration data only. It never creates an official warning and never changes the classification.
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Bullets title="Information that was missing" items={result.missingInformation ?? []} tone="neutral" />
      <Bullets title="Reasons for uncertainty" items={result.uncertainty ?? []} tone="warning" />
      <Bullets title="Recommended next steps" items={result.nextSteps ?? []} tone="neutral" />

      <Card>
        <div className="border-b border-sand px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Sources searched and their limits</p>
        </div>
        <div className="px-4 py-3">
          <ul className="space-y-2.5">
            {result.sources.map((source, index) => (
              <li key={`${source.name}-${index}`} className="text-[11.5px]">
                <p className="text-ink">{source.name}</p>
                <p className="text-[10px] text-warm-grey">
                  {source.kind}
                  {source.reference ? ` · ${source.reference}` : ""}
                  {source.retrievedAt ? ` · retrieved ${formatDate(source.retrievedAt)}` : ""}
                </p>
                {source.url ? (
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 break-all font-mono text-[9.5px] text-ink underline decoration-sand underline-offset-2"
                  >
                    {source.url}
                    <Icon name="external" size={9} />
                  </a>
                ) : null}
                {source.note ? <p className="mt-0.5 text-[10px] leading-relaxed text-warm-grey">{source.note}</p> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-sand pt-3 text-[10.5px] leading-relaxed text-warm-grey">{result.limitations}</p>
        </div>
      </Card>

      <p className="flex items-start gap-2 text-[10px] leading-relaxed text-warm-grey">
        <Icon name="info" size={12} className="mt-0.5 shrink-0" />
        {meta.description} EvideX supports evidence review; it does not replace laboratory testing or regulatory confirmation.
      </p>
    </div>
  );
}
