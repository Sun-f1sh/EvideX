import Link from "next/link";
import { Badge, Card, type Tone } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { ALERT_TYPE_META, RECORD_TYPE_META, SEVERITY_META, VERIFICATION_LEVEL_META, formatDate, formatDateTime } from "@/lib/format";

export function ReportPreview() {
  const rows: Array<{ field: string; submitted: string; reference: string; status: string; tone: Tone }> = [
    { field: "Medicine name", submitted: "Chericof", reference: "Chericof", status: "Match", tone: "positive" },
    { field: "Batch number", submitted: "L60645", reference: "L60645", status: "Match", tone: "positive" },
    { field: "Manufacturer", submitted: "Sun Pharmaceutical…", reference: "Sun Pharmaceutical Industries Ltd", status: "Match", tone: "positive" },
    { field: "Alert check", submitted: "Batch L60645", reference: "Simulated quality defect notice", status: "Alert", tone: "warning" },
  ];

  return (
    <div className="relative">
      <div className="absolute -inset-3 -z-10 rounded bg-gold/10 blur-xl" aria-hidden="true" />
      <div className="card overflow-hidden shadow-lift">
        <div className="flex items-center justify-between gap-3 border-b border-sand bg-parchment-light px-4 py-2.5">
          <span className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-warm-grey">
            <Icon name="verify" size={13} className="text-gold" />
            Verification record
          </span>
          <span className="tnum font-mono text-[10px] text-warm-grey">EVX-4F2A9C11</span>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-serif text-[22px] leading-none text-ink">Chericof</h3>
              <p className="mt-1.5 text-[11px] text-warm-grey">
                Batch <span className="font-mono text-ink-deep">L60645</span> · Oral syrup · 10 ml
              </p>
            </div>
            <Badge tone="warning">Potential concern</Badge>
          </div>

          <div className="mt-4 rounded border border-gold/30 bg-[#F7EFDE] px-3.5 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7A5A20]">Classification</p>
            <p className="mt-1 font-serif text-[15px] text-ink">Potential Concern</p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-ink-deep/75">
              Batch matches a simulated alert record. Review the cited alert and limitations before drawing conclusions.
            </p>
          </div>

          <ul className="mt-4 divide-y divide-sand/70">
            {rows.map((row) => (
              <li key={row.field} className="grid grid-cols-[1fr_auto] items-center gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.08em] text-warm-grey">{row.field}</p>
                  <p className="truncate text-[11.5px] text-ink-deep">{row.submitted}</p>
                </div>
                <Badge tone={row.tone}>{row.status}</Badge>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-sand pt-3">
            <p className="text-[10px] leading-snug text-warm-grey">
              Source: simulated reference · SIM-1014
              <br />
              Evidence level: demonstration only
            </p>
            <span className="text-[10px] text-warm-grey">PDF report ready</span>
          </div>
        </div>
      </div>
      <p className="mt-3 flex items-start gap-2 text-[10.5px] leading-relaxed text-warm-grey">
        <Icon name="info" size={12} className="mt-0.5 shrink-0" />
        Interface preview built from the seeded simulated reference set, labelled as simulated at every step.
      </p>
    </div>
  );
}

export function ScanPreview() {
  const fields: Array<{ label: string; value: string; confidence: number }> = [
    { label: "Medicine name", value: "Dolo 650", confidence: 88 },
    { label: "Batch number", value: "DL6503Q", confidence: 93 },
    { label: "Expiry date", value: "29/02/2028", confidence: 71 },
    { label: "Manufacturer", value: "Micro Labs Ltd", confidence: 64 },
  ];

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-sand bg-parchment-light px-4 py-2.5">
        <span className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-warm-grey">
          <Icon name="scan" size={13} className="text-gold" />
          SmartScan extraction
        </span>
        <Badge tone="muted">Sample</Badge>
      </div>
      <div className="grid gap-0 sm:grid-cols-[150px_1fr]">
        <div className="flex flex-col items-center justify-center gap-2 border-b border-sand bg-parchment/60 px-4 py-8 sm:border-b-0 sm:border-r">
          <div className="flex h-20 w-16 flex-col justify-between rounded-sm border border-sand bg-paper p-1.5 shadow-hairline">
            <div className="h-1 w-8 rounded-full bg-ink/70" />
            <div className="space-y-1">
              <div className="h-[2px] w-10 rounded bg-ink/25" />
              <div className="h-[2px] w-8 rounded bg-ink/20" />
              <div className="h-[2px] w-11 rounded bg-ink/15" />
            </div>
            <div className="h-1 w-6 rounded bg-gold/60" />
          </div>
          <p className="text-center text-[9px] leading-tight text-warm-grey">On-device OCR<br />image never uploaded</p>
        </div>
        <div className="p-4">
          <ul className="space-y-3">
            {fields.map((field) => (
              <li key={field.label}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[10px] uppercase tracking-[0.08em] text-warm-grey">{field.label}</span>
                  <span className="tnum text-[10px] text-warm-grey">{field.confidence}%</span>
                </div>
                <p className="mt-0.5 text-[12px] text-ink-deep">{field.value}</p>
                <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-parchment">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${field.confidence}%`, backgroundColor: field.confidence >= 75 ? "#627B56" : "#B49353" }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-sand pt-2.5 text-[10px] leading-relaxed text-warm-grey">
            Every field stays editable. Values below threshold are flagged for confirmation.
          </p>
        </div>
      </div>
    </Card>
  );
}

export interface PreviewMedicine {
  id: number;
  name: string;
  record_type: string;
  batch_number: string | null;
  manufacturer_name: string | null;
  updated_at: string;
}

export function DatabasePreview({ records }: { records: PreviewMedicine[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-sand px-4 py-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-warm-grey">Reference records</p>
        <Link href="/features" className="text-[11px] text-ink underline decoration-sand underline-offset-4">
          Capabilities
        </Link>
      </div>
      {records.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-warm-grey">No records available in this deployment.</p>
      ) : (
        <ul className="divide-y divide-sand/70">
          {records.map((record) => {
            const meta = RECORD_TYPE_META[record.record_type] ?? RECORD_TYPE_META.simulated;
            return (
              <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">{record.name}</p>
                  <p className="mt-0.5 text-[10.5px] text-warm-grey">
                    {record.manufacturer_name ?? "Unattributed"}
                    {record.batch_number ? (
                      <>
                        {" · "}
                        <span className="font-mono">{record.batch_number}</span>
                      </>
                    ) : null}
                  </p>
                </div>
                <Badge tone={meta.tone}>{meta.label}</Badge>
              </li>
            );
          })}
        </ul>
      )}
      <p className="border-t border-sand px-4 py-2.5 text-[10px] text-warm-grey">
        Live rows from this deployment. Provenance labels are stored with every record.
      </p>
    </Card>
  );
}

export interface PreviewAlert {
  id: number;
  title: string;
  authority: string;
  severity: string;
  publication_date: string | null;
  verification_level: string;
  alert_type: string;
}

export function AlertsPreview({ alerts }: { alerts: PreviewAlert[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-sand px-4 py-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-warm-grey">Monitored alerts</p>
        <span className="text-[10px] text-warm-grey">{alerts.length} active</span>
      </div>
      {alerts.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-xs text-ink-deep">No alerts stored yet.</p>
          <p className="mt-1 text-[10.5px] text-warm-grey">An administrator can synchronise official sources from the console.</p>
        </div>
      ) : (
        <ul className="divide-y divide-sand/70">
          {alerts.map((alert) => {
            const severity = SEVERITY_META[alert.severity] ?? SEVERITY_META.low;
            const level = VERIFICATION_LEVEL_META[alert.verification_level] ?? VERIFICATION_LEVEL_META.simulated;
            return (
              <li key={alert.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={severity.tone}>{severity.label}</Badge>
                  <Badge tone={level.tone}>{level.label}</Badge>
                  <span className="text-[10px] text-warm-grey">{ALERT_TYPE_META[alert.alert_type]}</span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[12px] leading-snug text-ink">{alert.title}</p>
                <p className="mt-1 text-[10px] text-warm-grey">
                  {alert.authority} · {formatDate(alert.publication_date)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <p className="border-t border-sand px-4 py-2.5 text-[10px] text-warm-grey">
        Official records come from documented interfaces; simulated records say so.
      </p>
    </Card>
  );
}

export interface PreviewSource {
  key: string;
  name: string;
  kind: string;
  status: string;
  enabled: number;
  last_synced_at: string | null;
  reliability: string;
}

const STATUS_TONE: Record<string, Tone> = {
  connected: "positive",
  error: "critical",
  rate_limited: "warning",
  no_api: "muted",
  not_configured: "muted",
};

const STATUS_LABEL: Record<string, string> = {
  connected: "Connected",
  error: "Error",
  rate_limited: "Rate limited",
  no_api: "No public API",
  not_configured: "Not configured",
};

export function SourcesPreview({ sources }: { sources: PreviewSource[] }) {
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y divide-sand/70">
        {sources.map((source) => (
          <li key={source.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-[12.5px] text-ink">{source.name}</p>
              <p className="mt-0.5 text-[10px] text-warm-grey">
                {source.enabled ? "Enabled" : "Disabled"} · {source.last_synced_at ? `Last sync ${formatDateTime(source.last_synced_at)}` : "No sync recorded"}
              </p>
            </div>
            <Badge tone={STATUS_TONE[source.status] ?? "muted"}>{STATUS_LABEL[source.status] ?? source.status}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}
