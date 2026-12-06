import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { alertDetail } from "@/lib/alerts";
import { all } from "@/lib/db";
import { ALERT_TYPE_META, SEVERITY_META, VERIFICATION_LEVEL_META, formatDate, formatDateTime } from "@/lib/format";
import { Badge, Card, CardHeader, KeyValue, LinkButton } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const alert = await alertDetail(Number(id));
  return { title: alert ? alert.title.slice(0, 60) : "Alert" };
}

export default async function AlertDetailPage({ params }: { params: Params }) {
  const { id } = await params;
  const alert = await alertDetail(Number(id));
  if (!alert) notFound();

  const [medicine] = await all<{ id: number; name: string; record_type: string }>(
    "SELECT id, name, record_type FROM medicines WHERE lower(name) = lower(?) OR id = ? LIMIT 1",
    alert.medicine_name,
    alert.medicine_id ?? 0
  );

  const severityMeta = SEVERITY_META[alert.severity] ?? SEVERITY_META.low;
  const levelMeta = VERIFICATION_LEVEL_META[alert.verification_level] ?? VERIFICATION_LEVEL_META.simulated;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/app/alerts" className="inline-flex items-center gap-1 text-[11px] text-warm-grey hover:text-ink">
          <Icon name="chevronLeft" size={12} /> Regulatory alerts
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge tone={severityMeta.tone}>{severityMeta.label} severity</Badge>
          <Badge tone={levelMeta.tone}>{levelMeta.label}</Badge>
          <span className="text-[11px] text-warm-grey">{ALERT_TYPE_META[alert.alert_type] ?? alert.alert_type}</span>
          {alert.status !== "active" ? <Badge tone="muted">{alert.status}</Badge> : null}
        </div>
        <h1 className="mt-2 max-w-3xl font-serif text-[28px] leading-tight text-ink sm:text-[32px]">{alert.title}</h1>
        <p className="mt-1.5 text-[12px] text-warm-grey">
          {alert.authority} · published {formatDate(alert.publication_date)} · last checked {formatDateTime(alert.last_checked_at)}
        </p>
      </div>

      {alert.verification_level === "simulated" ? (
        <div className="rounded border border-gold/40 bg-[#F7EFDE] px-4 py-3 text-[12px] leading-relaxed text-ink-deep/85">
          <strong className="font-medium text-ink">Simulated alert.</strong> This record exists to demonstrate alert matching and
          is <em>not</em> a regulatory notice. It has no issuing authority and must never be cited as one.
        </div>
      ) : alert.verification_level === "admin_entered" ? (
        <div className="rounded border border-sand bg-parchment px-4 py-3 text-[12px] leading-relaxed text-ink-deep/85">
          <strong className="font-medium text-ink">Administrator-entered record.</strong> The issuer and source URL are recorded
          below. Validate the source before relying on this alert in a regulatory decision.
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <Card>
          <CardHeader title="Alert statement" description="As recorded from the source" />
          <div className="p-5">
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-ink-deep/90">{alert.summary}</p>
            {alert.source_url ? (
              <div className="mt-4 border-t border-sand pt-3">
                <p className="text-[10px] uppercase tracking-[0.1em] text-warm-grey">Traceable source</p>
                <a
                  href={alert.source_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="mt-1 inline-flex items-start gap-1 break-all font-mono text-[10.5px] text-ink underline decoration-sand underline-offset-2"
                >
                  {alert.source_url}
                  <Icon name="external" size={10} className="mt-0.5 shrink-0" />
                </a>
              </div>
            ) : null}
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Alert metadata" />
            <dl className="divide-y divide-sand/60 px-5 py-2">
              <KeyValue label="Medicine">{alert.medicine_name}</KeyValue>
              <KeyValue label="Batch" mono>{alert.batch_number ?? "No batch restriction"}</KeyValue>
              <KeyValue label="Manufacturer">{alert.manufacturer_name ?? "—"}</KeyValue>
              <KeyValue label="Issuing authority">{alert.authority}</KeyValue>
              <KeyValue label="Publication date">{formatDate(alert.publication_date)}</KeyValue>
              <KeyValue label="Alert type">{ALERT_TYPE_META[alert.alert_type] ?? alert.alert_type}</KeyValue>
              <KeyValue label="Data source">{alert.source_name ?? "—"}</KeyValue>
              <KeyValue label="Source reference" mono>{alert.external_ref ?? "—"}</KeyValue>
            </dl>
          </Card>

          <Card className="p-5">
            <p className="eyebrow">Related record</p>
            {medicine ? (
              <>
                <Link href={`/app/database/${medicine.id}`} className="mt-2 block font-serif text-[18px] text-ink hover:underline">
                  {medicine.name}
                </Link>
                <p className="mt-1 text-[11px] text-warm-grey">View the reference record and its batches.</p>
              </>
            ) : (
              <p className="mt-2 text-[11.5px] leading-relaxed text-warm-grey">
                No reference record is linked to this alert. The alert still applies by medicine name during verification.
              </p>
            )}
            <LinkButton href={`/app/verify?name=${encodeURIComponent(alert.medicine_name)}`} variant="gold" size="sm" className="mt-3 w-full" icon="verify">
              Verify this medicine
            </LinkButton>
          </Card>
        </div>
      </div>

      <p className="text-[10.5px] leading-relaxed text-warm-grey">
        Alerts are matched at medicine and batch level during verification. An alert that does not apply to the submitted batch
        is not used against it. Absence of an alert is not evidence of product quality.
      </p>
    </div>
  );
}
