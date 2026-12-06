import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { medicineAlerts, medicineBatches, medicineDetail, medicineHistory } from "@/lib/medicines";
import { todayIso } from "@/lib/verification/text";
import {
  ALERT_TYPE_META,
  CLASSIFICATION_META,
  EVIDENCE_LEVEL_META,
  RECORD_TYPE_META,
  SEVERITY_META,
  VERIFICATION_LEVEL_META,
  formatDate,
  formatDateTime,
  type Classification,
  type EvidenceLevelLabel,
} from "@/lib/format";
import { Badge, Card, CardHeader, EmptyState, KeyValue, LinkButton } from "@/components/ui/primitives";
import { can } from "@/lib/permissions";
import { Icon } from "@/components/ui/Icon";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const medicine = await medicineDetail(Number(id));
  return { title: medicine ? medicine.name : "Reference record" };
}

export default async function MedicineDetailPage({ params }: { params: Params }) {
  const { id } = await params;
  const medicine = await medicineDetail(Number(id));
  if (!medicine) notFound();

  const user = await getSessionUser();
  const batches = await medicineBatches(medicine.id);
  const alerts = await medicineAlerts(medicine.id, medicine.name);
  const history = await medicineHistory(medicine.id);
  const meta = RECORD_TYPE_META[medicine.record_type] ?? RECORD_TYPE_META.simulated;
  const today = todayIso();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/app/database" className="inline-flex items-center gap-1 text-[11px] text-warm-grey hover:text-ink">
            <Icon name="chevronLeft" size={12} /> Medicine database
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-[30px] leading-tight text-ink">{medicine.name}</h1>
            <Badge tone={meta.tone}>{meta.label}</Badge>
            {medicine.status === "archived" ? <Badge tone="muted">Archived</Badge> : null}
          </div>
          <p className="mt-1 text-[12.5px] text-warm-grey">
            {medicine.manufacturer_name ?? "Manufacturer not recorded"}
            {medicine.brand && medicine.brand !== medicine.name ? ` · brand ${medicine.brand}` : ""}
            {medicine.category ? ` · ${medicine.category}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href={`/app/verify?name=${encodeURIComponent(medicine.name)}`} variant="gold" size="sm" icon="verify">
            Verify this medicine
          </LinkButton>
          {user && can(user.roleKey, "medicines.write") ? (
            <LinkButton href="/admin/medicines" variant="outline" size="sm" icon="edit">
              Manage records
            </LinkButton>
          ) : null}
        </div>
      </div>

      {medicine.record_type === "simulated" ? (
        <div className="rounded border border-gold/40 bg-[#F7EFDE] px-4 py-3 text-[12px] leading-relaxed text-ink-deep/85">
          <strong className="font-medium text-ink">Simulated reference record.</strong> This entry is demonstration data shipped
          with the deployment{medicine.source_ref ? ` (${medicine.source_ref})` : ""}. It is not an authenticated medicine and has
          not been validated by a regulator.
        </div>
      ) : medicine.record_type === "user_submitted" ? (
        <div className="rounded border border-sand bg-parchment px-4 py-3 text-[12px] leading-relaxed text-ink-deep/85">
          <strong className="font-medium text-ink">User-submitted record.</strong> Not independently verified. Treat as an
          unconfirmed reference.
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <Card>
          <CardHeader title="Record profile" description="Fields as stored, with provenance and completeness" />
          <div className="grid gap-x-8 p-5 sm:grid-cols-2">
            <dl className="divide-y divide-sand/60">
              <KeyValue label="Composition">{medicine.composition ?? "—"}</KeyValue>
              <KeyValue label="Strength">{medicine.strength ?? "—"}</KeyValue>
              <KeyValue label="Dosage form">{medicine.dosage_form ?? "—"}</KeyValue>
              <KeyValue label="Licence number" mono>{medicine.licence_number ?? "—"}</KeyValue>
              <KeyValue label="Category">{medicine.category ?? "—"}</KeyValue>
            </dl>
            <dl className="divide-y divide-sand/60">
              <KeyValue label="Record type">{meta.label}</KeyValue>
              <KeyValue label="Source">{medicine.source_name ?? "—"}</KeyValue>
              <KeyValue label="Source reference" mono>{medicine.source_ref ?? "—"}</KeyValue>
              <KeyValue label="Retrieved">{medicine.retrieved_at ? formatDateTime(medicine.retrieved_at) : "—"}</KeyValue>
              <KeyValue label="Last updated">{formatDateTime(medicine.updated_at)}</KeyValue>
              <KeyValue label="Completeness">{medicine.completeness}%</KeyValue>
            </dl>
          </div>
          {medicine.description ? (
            <div className="border-t border-sand px-5 py-4">
              <p className="text-[10px] uppercase tracking-[0.1em] text-warm-grey">Description</p>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-deep/85">{medicine.description}</p>
            </div>
          ) : null}
          {medicine.source_url ? (
            <div className="border-t border-sand px-5 py-3">
              <a href={medicine.source_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 break-all font-mono text-[10px] text-ink underline decoration-sand underline-offset-2">
                {medicine.source_url}
                <Icon name="external" size={10} />
              </a>
            </div>
          ) : null}
          <div className="border-t border-sand px-5 py-3">
            <p className="text-[10px] leading-relaxed text-warm-grey">{meta.note}</p>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Batches" description={`${batches.length} recorded`} />
            {batches.length === 0 ? (
              <EmptyState compact icon="database" title="No batch data" description="Batch matching is not possible for this record." />
            ) : (
              <ul className="divide-y divide-sand/70">
                {batches.map((batch) => {
                  const expired = batch.expires_on ? batch.expires_on < today : false;
                  return (
                    <li key={batch.id} className="px-4 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12px] text-ink">{batch.batch_number}</span>
                        <div className="flex gap-1">
                          {batch.status === "recalled" ? <Badge tone="critical">Recalled</Badge> : null}
                          {expired ? <Badge tone="warning">Expired</Badge> : <Badge tone="positive">In date</Badge>}
                        </div>
                      </div>
                      <p className="mt-0.5 text-[10px] text-warm-grey">
                        Mfg {batch.manufactured_on ? formatDate(batch.manufactured_on) : "—"} · Exp{" "}
                        {batch.expires_on ? formatDate(batch.expires_on) : "—"}
                      </p>
                      {batch.notes ? <p className="mt-0.5 text-[10px] text-warm-grey">{batch.notes}</p> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Alerts" description="Medicine-level and batch-level" />
            {alerts.length === 0 ? (
              <EmptyState compact icon="alerts" title="No alerts recorded" description="No alert references this medicine or its batches." />
            ) : (
              <ul className="divide-y divide-sand/70">
                {alerts.map((alert) => {
                  const severity = SEVERITY_META[alert.severity] ?? SEVERITY_META.low;
                  const level = VERIFICATION_LEVEL_META[alert.verification_level] ?? VERIFICATION_LEVEL_META.simulated;
                  return (
                    <li key={alert.id} className="px-4 py-2.5">
                      <Link href={`/app/alerts/${alert.id}`} className="text-[11.5px] text-ink hover:underline">
                        {alert.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge tone={severity.tone}>{severity.label}</Badge>
                        <Badge tone={level.tone}>{level.label}</Badge>
                        <span className="text-[10px] text-warm-grey">{formatDate(alert.publication_date)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader title="Verification history" description="Checks that matched this record" />
        {history.length === 0 ? (
          <EmptyState compact icon="history" title="No verifications yet" description="No checks have matched this record." />
        ) : (
          <ul className="divide-y divide-sand/70">
            {history.map((row) => {
              const classification = CLASSIFICATION_META[row.classification as Classification];
              return (
                <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="font-mono text-[10.5px] text-warm-grey">{row.public_id}</span>
                  <span className="tnum text-[10.5px] text-warm-grey">{formatDateTime(row.created_at)}</span>
                  <Badge tone={classification.tone}>{classification.short}</Badge>
                  <Badge tone={EVIDENCE_LEVEL_META[(row.evidence_level ?? "legacy") as EvidenceLevelLabel]?.tone ?? "muted"}>
                    {EVIDENCE_LEVEL_META[(row.evidence_level ?? "legacy") as EvidenceLevelLabel]?.short ?? "Legacy"}
                  </Badge>
                  <Link href={`/app/history/${row.id}`} className="text-[10.5px] text-ink underline decoration-sand underline-offset-4">
                    Open
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <p className="text-[10px] text-warm-grey">
        Alert count reflects stored alerts, not a live feed.{" "}
        {alerts.some((alert) => alert.alert_type) ? `Types: ${Array.from(new Set(alerts.map((alert) => ALERT_TYPE_META[alert.alert_type] ?? alert.alert_type))).join(", ")}.` : ""}
      </p>
    </div>
  );
}
