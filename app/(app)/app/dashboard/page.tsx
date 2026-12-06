import type { Metadata } from "next";
import Link from "next/link";
import { dashboardSnapshot } from "@/lib/analytics";
import { getSessionUser } from "@/lib/auth";
import { CLASSIFICATION_META, RECORD_TYPE_META, formatDateTime, formatDate, number, relativeTime, type Classification } from "@/lib/format";
import { Badge, Card, CardHeader, EmptyState, LinkButton, Stat, type Tone } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { DonutChart, LineChart } from "@/components/ui/Charts";
import { QuickVerify } from "@/components/app/QuickVerify";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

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

const CLASS_COLORS: Record<string, string> = {
  official_alert: "#A52A32",
  potential_concern: "#B49353",
  no_alert_found: "#627B56",
  unverified_reference: "#24231F",
  insufficient_information: "#817D73",
};

export default async function DashboardPage() {
  const user = await getSessionUser();
  const snapshot = await dashboardSnapshot();
  const counts = snapshot.counts;
  const concerns = snapshot.classification.find((row) => row.classification === "potential_concern")?.count ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Intelligence overview</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">
            {greeting()}, {user?.name.split(" ")[0] ?? "analyst"}.
          </h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            Every figure below is computed from records stored in this deployment. Simulated references are counted
            separately from official-source records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/app/smartscan" variant="outline" size="sm" icon="scan">
            SmartScan
          </LinkButton>
          <LinkButton href="/app/verify" variant="gold" size="sm" icon="verify">
            New verification
          </LinkButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded border border-sand bg-paper px-4 py-2.5">
        <Badge tone="positive">Stored records</Badge>
        <span className="text-[11px] text-warm-grey">
          {number(counts.medicinesOfficial)} official-source · {number(counts.medicinesSimulated)} simulated ·{" "}
          {number(counts.sourcesEnabled)}/{number(counts.sourcesTotal)} sources enabled
        </span>
        <span className="ml-auto text-[10.5px] text-warm-grey">
          {snapshot.lastSync ? `Last successful sync ${relativeTime(snapshot.lastSync.last_synced_at)} · ${snapshot.lastSync.name}` : "No successful source synchronisation recorded yet"}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Stat label="Medicine records" value={number(counts.medicines)} note={`${number(counts.medicinesOfficial)} official-source, ${number(counts.medicinesSimulated)} simulated`} icon="database" href="/app/database" />
        <Stat label="Verification requests" value={number(counts.verifications)} note="All records stored for this deployment" icon="verify" href="/app/history" />
        <Stat label="Database matches" value={number(counts.matches)} note="Checks where a reference record was matched" icon="check" tone="positive" />
        <Stat label="Potential concerns" value={number(concerns)} note="Conflicts or non-official alert matches" icon="warning" tone="warning" href="/app/history?classification=potential_concern" />
        <Stat label="Official alerts" value={number(counts.officialAlerts)} note={`${number(counts.activeAlerts)} active alerts in total`} icon="alerts" tone="critical" href="/app/alerts" />
        <Stat label="Unverified references" value={number(counts.unverified)} note="No sufficiently reliable record matched" icon="info" href="/app/history?classification=unverified_reference" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <Card>
          <CardHeader
            title="Verification trends"
            description="Daily classification counts, last 14 days"
            actions={<Link href="/app/analytics" className="text-[11px] text-ink underline decoration-sand underline-offset-4 hover:decoration-gold">Analytics</Link>}
          />
          <div className="p-4 sm:p-5">
            <LineChart
              points={snapshot.trend}
              series={[
                { key: "potential_concern", label: "Concern", color: "#B49353" },
                { key: "official_alert", label: "Official alert", color: "#A52A32" },
                { key: "no_alert_found", label: "No alert", color: "#627B56" },
                { key: "unverified_reference", label: "Unverified", color: "#24231F" },
              ]}
              ariaLabel="Verification requests per day by classification over the last fourteen days"
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Classification distribution" description="All stored verification records" />
          <div className="p-4 sm:p-5">
            {snapshot.classification.length === 0 ? (
              <EmptyState compact icon="analytics" title="No verifications yet" description="Run a verification to populate the distribution." />
            ) : (
              <DonutChart
                ariaLabel="Distribution of verification classifications"
                centerLabel="checks"
                segments={snapshot.classification.map((row) => ({
                  label: CLASSIFICATION_META[row.classification as Classification]?.short ?? row.classification,
                  value: Number(row.count),
                  color: CLASS_COLORS[row.classification] ?? "#817D73",
                }))}
              />
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <Card>
          <CardHeader
            title="Quick verification"
            description="A name or batch is enough to run an evidence check"
            actions={<Link href="/app/verify" className="text-[11px] text-ink underline decoration-sand underline-offset-4">Full workspace</Link>}
          />
          <div className="p-4 sm:p-5">
            <QuickVerify />
          </div>
        </Card>

        <Card>
          <CardHeader title="Source availability" description="Status from the last recorded test or synchronisation" />
          <ul className="divide-y divide-sand/70">
            {snapshot.sources.slice(0, 6).map((source) => (
              <li key={source.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] text-ink">{source.name}</p>
                  <p className="text-[10px] text-warm-grey">
                    {source.enabled ? (source.last_synced_at ? `Synced ${relativeTime(source.last_synced_at)}` : "No sync recorded") : "Disabled"}
                  </p>
                </div>
                <Badge tone={STATUS_TONE[source.status] ?? "muted"}>{STATUS_LABEL[source.status] ?? source.status}</Badge>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-t border-sand px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-[10.5px] text-warm-grey">
              <Icon name="scan" size={12} /> OCR: {number(counts.scans)} scans · {counts.avgOcrConfidence}% average confidence
            </span>
            <Link href="/app/sources" className="text-[10.5px] text-ink underline decoration-sand underline-offset-4">
              Register
            </Link>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader
            title="Recent activity"
            description="Latest verification records"
            actions={<Link href="/app/history" className="text-[11px] text-ink underline decoration-sand underline-offset-4">All history</Link>}
          />
          {snapshot.recent.length === 0 ? (
            <EmptyState compact icon="history" title="No verifications yet" description="Your first verification will appear here." action={<LinkButton href="/app/verify" size="sm" variant="gold">Verify a medicine</LinkButton>} />
          ) : (
            <ul className="divide-y divide-sand/70">
              {snapshot.recent.map((row) => {
                const input = JSON.parse(row.input_json) as Record<string, string | null>;
                const meta = CLASSIFICATION_META[row.classification as Classification];
                return (
                  <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] text-ink">
                        {input.name || "Unnamed submission"}
                        {input.batchNumber ? <span className="ml-1.5 font-mono text-[10.5px] text-warm-grey">· {input.batchNumber}</span> : null}
                      </p>
                      <p className="truncate text-[10px] text-warm-grey">
                        {row.public_id} · {formatDateTime(row.created_at)}
                        {row.user_name ? ` · ${row.user_name}` : ""}
                      </p>
                    </div>
                    <Badge tone={meta.tone}>{meta.short}</Badge>
                    <Link href={`/app/history/${row.id}`} className="text-[10.5px] text-ink underline decoration-sand underline-offset-4">
                      Open
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Recently updated records" description="Reference records, newest changes first" />
          <ul className="divide-y divide-sand/70">
            {snapshot.recentMedicines.map((medicine) => {
              const meta = RECORD_TYPE_META[medicine.record_type] ?? RECORD_TYPE_META.simulated;
              return (
                <li key={medicine.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/app/database/${medicine.id}`} className="truncate text-[12px] text-ink hover:underline">
                      {medicine.name}
                    </Link>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </div>
                  <p className="mt-0.5 text-[10px] text-warm-grey">
                    {medicine.manufacturer_name ?? "Unattributed"} · {formatDate(medicine.updated_at)} · {medicine.completeness}% complete
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded border border-sand bg-paper px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.12em] text-warm-grey">Verification activity (30d)</p>
          <p className="tnum mt-1 font-serif text-xl text-ink">{number(snapshot.activity.reduce((sum, day) => sum + day.count, 0))}</p>
          <p className="mt-0.5 text-[10px] text-warm-grey">checks across {snapshot.activity.length} days</p>
        </div>
        <div className="rounded border border-sand bg-paper px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.12em] text-warm-grey">OCR activity</p>
          <p className="tnum mt-1 font-serif text-xl text-ink">{number(counts.scans30d)}</p>
          <p className="mt-0.5 text-[10px] text-warm-grey">scans in the last 30 days · avg {counts.avgOcrConfidence}%</p>
        </div>
        <div className="rounded border border-sand bg-paper px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.12em] text-warm-grey">Data quality</p>
          <p className="tnum mt-1 font-serif text-xl text-ink">
            {counts.activeAlerts === 0 ? "No alerts" : `${number(counts.officialAlerts)} official`}
          </p>
          <p className="mt-0.5 text-[10px] text-warm-grey">official-source alerts currently active</p>
        </div>
      </div>
    </div>
  );
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
