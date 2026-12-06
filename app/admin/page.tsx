import type { Metadata } from "next";
import Link from "next/link";
import { adminSnapshot } from "@/lib/analytics";
import { Badge, Card, CardHeader, EmptyState, LinkButton, Stat, type Tone } from "@/components/ui/primitives";
import { BarChart, DonutChart, LineChart } from "@/components/ui/Charts";
import { Icon } from "@/components/ui/Icon";
import { formatDateTime, number, relativeTime } from "@/lib/format";

export const metadata: Metadata = { title: "Administrator overview" };
export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, Tone> = {
  connected: "positive",
  error: "critical",
  rate_limited: "warning",
  no_api: "muted",
  not_configured: "muted",
};

export default async function AdminOverviewPage() {
  const snapshot = await adminSnapshot();
  const operational: Array<{ tone: Tone; title: string; detail: string; href: string }> = [];

  if (snapshot.jobs.failed7d > 0) {
    operational.push({
      tone: "critical",
      title: `${snapshot.jobs.failed7d} failed synchronisation job${snapshot.jobs.failed7d === 1 ? "" : "s"} in the last 7 days`,
      detail: "Inspect the error and retry from Data sources or the job table below.",
      href: "/admin/sources",
    });
  }
  if (snapshot.sources.failing > 0) {
    operational.push({
      tone: "warning",
      title: `${snapshot.sources.failing} source${snapshot.sources.failing === 1 ? "" : "s"} reporting a connection error`,
      detail: "Run a connection test before trusting the last synchronisation state.",
      href: "/admin/sources",
    });
  }
  if (snapshot.sources.unsynced > 0) {
    operational.push({
      tone: "neutral",
      title: `${snapshot.sources.unsynced} sync-capable source${snapshot.sources.unsynced === 1 ? "" : "s"} never synchronised`,
      detail: "Run a manual synchronisation to establish a baseline and record the outcome.",
      href: "/admin/sources",
    });
  }
  if (snapshot.health.integrity !== "ok") {
    operational.push({
      tone: "critical",
      title: `Database integrity check returned "${snapshot.health.integrity}"`,
      detail: "Stop writes and restore from the most recent verified backup.",
      href: "/admin/config",
    });
  }
  if (snapshot.alerts.draft > 0) {
    operational.push({
      tone: "warning",
      title: `${snapshot.alerts.draft} alert record${snapshot.alerts.draft === 1 ? "" : "s"} in draft`,
      detail: "Draft alerts are not used by the verification engine until published.",
      href: "/admin/alerts",
    });
  }

  const activity = snapshot.activity.map((row) => ({ label: row.date, values: { total: row.count } }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Operations</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink">Platform overview</h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            Operational health across identity, reference data, alert ingestion and the database. Counts are read directly from
            the database at request time.
          </p>
        </div>
        <LinkButton href="/app/verify" variant="outline" size="sm" icon="verify">
          Open verification workspace
        </LinkButton>
      </div>

      {operational.length ? (
        <div className="space-y-2">
          {operational.map((item) => (
            <Link key={item.title} href={item.href} className="block">
              <div
                className={`flex flex-wrap items-center gap-3 rounded border px-4 py-2.5 transition-colors hover:brightness-[0.99] ${
                  item.tone === "critical"
                    ? "border-crimson/25 bg-crimson-muted/60"
                    : item.tone === "warning"
                      ? "border-gold/40 bg-[#F7EFDE]"
                      : "border-sand bg-paper"
                }`}
              >
                <Icon name={item.tone === "critical" ? "warning" : item.tone === "warning" ? "warning" : "info"} size={15} />
                <span className="text-[12px] font-medium text-ink">{item.title}</span>
                <span className="hidden text-[11px] text-warm-grey md:block">{item.detail}</span>
                <Icon name="chevronRight" size={13} className="ml-auto text-warm-grey" />
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="rounded border border-olive/25 bg-[#EDF1E8] px-4 py-2.5 text-[11.5px] text-olive">
          No operational alerts. Sources are connected, no recent job failures, and the database integrity check passed.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Registered users" value={number(snapshot.users.total)} note={`${number(snapshot.users.active)} active · ${number(snapshot.users.suspended)} suspended`} icon="users" href="/admin/users" />
        <Stat label="Medicine records" value={number(snapshot.medicines.total)} note={`${number(snapshot.medicines.official)} official · ${number(snapshot.medicines.simulated)} simulated`} icon="database" href="/admin/medicines" />
        <Stat label="Verification requests" value={number(snapshot.verifications.total)} note={`${number(snapshot.verifications.last7d)} in the last 7 days`} icon="verify" />
        <Stat label="Official alerts" value={number(snapshot.alerts.official)} note={`${number(snapshot.alerts.active)} active alerts of any provenance`} icon="alerts" href="/admin/alerts" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
        <Card>
          <CardHeader title="System activity" description="Verification requests per day, last 14 days" />
          <div className="p-4 sm:p-5">
            <LineChart
              points={activity}
              series={[{ key: "total", label: "Verifications", color: "#171714" }]}
              ariaLabel="Daily verification requests over fourteen days"
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Job outcomes" description="Synchronisation jobs recorded" />
          <div className="p-4 sm:p-5">
            <DonutChart
              ariaLabel="Synchronisation job outcomes"
              centerLabel="jobs"
              segments={[
                { label: "Succeeded (7d)", value: snapshot.jobs.succeeded7d, color: "#627B56" },
                { label: "Failed (7d)", value: snapshot.jobs.failed7d, color: "#A52A32" },
                { label: "Running", value: snapshot.jobs.running, color: "#B49353" },
              ]}
            />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader
            title="Background jobs"
            description="Latest synchronisation activity"
            actions={<Link href="/admin/sources" className="text-[11px] text-ink underline decoration-sand underline-offset-4">Manage sources</Link>}
          />
          {snapshot.recentJobs.length === 0 ? (
            <EmptyState compact icon="refresh" title="No jobs recorded" description="Manual or scheduled synchronisations will appear here." />
          ) : (
            <div className="table-wrap border-0 rounded-none">
              <table className="data-table min-w-[560px]">
                <thead>
                  <tr>
                    <th>Job</th>
                    <th>Source</th>
                    <th>Status</th>
                    <th>Started</th>
                    <th>Finished</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.recentJobs.map((job) => (
                    <tr key={job.id}>
                      <td className="font-mono text-[10.5px] text-warm-grey">#{job.id}</td>
                      <td className="max-w-[150px] truncate text-[11.5px] text-ink" title={job.source_name}>{job.source_name}</td>
                      <td>
                        <Badge tone={job.status === "succeeded" ? "positive" : job.status === "failed" ? "critical" : job.status === "partial" ? "warning" : "muted"}>
                          {job.status}
                        </Badge>
                      </td>
                      <td className="tnum text-[10.5px] text-warm-grey">{formatDateTime(job.started_at)}</td>
                      <td className="tnum text-[10.5px] text-warm-grey">{job.finished_at ? formatDateTime(job.finished_at) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Database health" description="SQLite operational metrics" />
          <dl className="divide-y divide-sand/60 px-5 py-1">
            {[
              ["Integrity check", snapshot.health.integrity],
              ["Tables", String(snapshot.health.tables)],
              ["Database size", `${(snapshot.health.databaseBytes / 1024 / 1024).toFixed(2)} MB`],
              ["WAL size", `${(snapshot.health.walBytes / 1024 / 1024).toFixed(2)} MB`],
              ["Free pages", String(snapshot.health.freelist)],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3 py-2">
                <dt className="text-[11px] text-warm-grey">{label}</dt>
                <dd className={`tnum text-[11.5px] ${label === "Integrity check" && value !== "ok" ? "text-crimson" : "text-ink"}`}>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="border-t border-sand px-5 py-3">
            <p className="text-[10px] leading-relaxed text-warm-grey">
              Backups are created with <span className="font-mono">npm run db:backup</span>, which checkpoints the write-ahead log
              before copying the database and keeps the ten most recent copies.
            </p>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Recent administrative actions"
          description="Append-only audit trail"
          actions={<Link href="/admin/audit" className="text-[11px] text-ink underline decoration-sand underline-offset-4">Full audit log</Link>}
        />
        {snapshot.audit.length === 0 ? (
          <EmptyState compact icon="file" title="No audit entries yet" description="Administrative actions and security events will appear here." />
        ) : (
          <div className="table-wrap border-0 rounded-none">
            <table className="data-table min-w-[680px]">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Actor</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.audit.map((entry) => (
                  <tr key={entry.id}>
                    <td className="font-mono text-[10.5px] text-ink">{entry.action}</td>
                    <td className="text-[11px] text-warm-grey">{entry.entity_type}{entry.entity_id ? ` #${entry.entity_id}` : ""}</td>
                    <td className="text-[11px] text-ink-deep">{entry.actor_email ?? "system"}</td>
                    <td className="tnum text-[10.5px] text-warm-grey">{relativeTime(entry.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Source status" description="Last recorded state per integration" />
        <div className="grid gap-px bg-sand sm:grid-cols-2 lg:grid-cols-3">
          {snapshot.sourceRows.map((source) => (
            <div key={source.key} className="bg-paper px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[11.5px] text-ink">{source.name}</p>
                <Badge tone={STATUS_TONE[source.status] ?? "muted"}>{source.status.replace("_", " ")}</Badge>
              </div>
              <p className="mt-0.5 text-[10px] text-warm-grey">
                {source.last_synced_at ? `Last sync ${relativeTime(source.last_synced_at)}` : "Never synchronised"}
                {source.last_sync_status ? ` · ${source.last_sync_status}` : ""}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader title="Users by role" description="Directory composition" />
          <div className="p-4">
            <BarChart
              bars={[
                { label: "Users", value: snapshot.users.total - snapshot.users.admins },
                { label: "Admins", value: snapshot.users.admins },
              ]}
              ariaLabel="Users by administrative rank"
              height={140}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Record composition" description="Reference data by provenance" />
          <div className="p-4">
            <DonutChart
              ariaLabel="Reference records by provenance"
              centerLabel="records"
              segments={[
                { label: "Official", value: snapshot.medicines.official, color: "#627B56" },
                { label: "Simulated", value: snapshot.medicines.simulated, color: "#B49353" },
                {
                  label: "Other",
                  value: Math.max(0, snapshot.medicines.total - snapshot.medicines.official - snapshot.medicines.simulated),
                  color: "#24231F",
                },
              ]}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
