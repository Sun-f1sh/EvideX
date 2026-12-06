import type { Metadata } from "next";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { can } from "@/lib/permissions";
import { SOURCE_KIND_META, formatDateTime, relativeTime } from "@/lib/format";
import { Badge, Card, EmptyState, LinkButton, type Tone } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = { title: "Data Sources" };
export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, Tone> = {
  connected: "positive",
  error: "critical",
  rate_limited: "warning",
  no_api: "muted",
  not_configured: "muted",
};

export default async function AppSourcesPage() {
  const user = await getSessionUser();
  const canManage = user ? can(user.roleKey, "sources.manage") : false;

  const sources = await all<{
    id: number;
    key: string;
    name: string;
    kind: string;
    authority: string;
    enabled: number;
    syncable: number;
    status: string;
    reliability: string;
    coverage_note: string | null;
    rate_limit_note: string | null;
    last_synced_at: string | null;
    last_sync_status: string | null;
    medicine_count: number;
    alert_count: number;
  }>(
    `SELECT ds.id, ds.key, ds.name, ds.kind, ds.authority, ds.enabled, ds.syncable, ds.status, ds.reliability,
            ds.coverage_note, ds.rate_limit_note, ds.last_synced_at, ds.last_sync_status,
            (SELECT COUNT(*) FROM medicines m WHERE m.data_source_id = ds.id) AS medicine_count,
            (SELECT COUNT(*) FROM regulatory_alerts a WHERE a.data_source_id = ds.id) AS alert_count
       FROM data_sources ds ORDER BY ds.enabled DESC, ds.kind, ds.name`
  );

  const jobs = await all<{
    id: number;
    source_name: string;
    status: string;
    started_at: string | null;
    records_seen: number;
    records_created: number;
    records_updated: number;
    records_skipped: number;
    error: string | null;
  }>(
    `SELECT j.id, ds.name AS source_name, j.status, j.started_at, j.records_seen, j.records_created, j.records_updated,
            j.records_skipped, j.error
       FROM sync_jobs j JOIN data_sources ds ON ds.id = j.source_id ORDER BY j.id DESC LIMIT 10`
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Data sources</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-ink sm:text-[32px]">Where the evidence comes from</h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            Connection status is recorded from the last test or synchronisation, not assumed. Sources without a public interface
            are listed as unavailable rather than simulated.
          </p>
        </div>
        {canManage ? (
          <LinkButton href="/admin/sources" variant="gold" size="sm" icon="sources">
            Manage sources
          </LinkButton>
        ) : (
          <span className="text-[10.5px] text-warm-grey">Source configuration requires an administrator role.</span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {sources.map((source) => {
          const kind = SOURCE_KIND_META[source.kind] ?? SOURCE_KIND_META.internal;
          return (
            <Card key={source.key} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-serif text-[18px] leading-snug text-ink">{source.name}</h2>
                  <p className="mt-0.5 text-[10.5px] text-warm-grey">{source.authority}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={kind.tone}>{kind.label}</Badge>
                  <Badge tone={STATUS_TONE[source.status] ?? "muted"}>{source.status.replace("_", " ")}</Badge>
                </div>
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-deep/80">{source.coverage_note ?? "No coverage note recorded."}</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-sand pt-2.5 text-[10.5px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-warm-grey">Enabled</dt>
                  <dd className="text-ink">{source.enabled ? "Yes" : "No"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-warm-grey">Reliability</dt>
                  <dd className="text-ink">{source.reliability}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-warm-grey">Records</dt>
                  <dd className="tnum text-ink">{source.medicine_count}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-warm-grey">Alerts</dt>
                  <dd className="tnum text-ink">{source.alert_count}</dd>
                </div>
                <div className="col-span-2 flex justify-between gap-2">
                  <dt className="text-warm-grey">Last synchronised</dt>
                  <dd className="text-ink">{source.last_synced_at ? relativeTime(source.last_synced_at) : "Never"}</dd>
                </div>
              </dl>
            </Card>
          );
        })}
      </div>

      <Card>
        <div className="flex items-center justify-between border-b border-sand px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Recent synchronisation jobs</p>
          <Link href="/app/alerts" className="text-[10.5px] text-ink underline decoration-sand underline-offset-4">
            Alert records
          </Link>
        </div>
        {jobs.length === 0 ? (
          <EmptyState compact icon="refresh" title="No synchronisation has run" description="An administrator can trigger a manual sync from the console. Scheduled runs appear here after they execute." />
        ) : (
          <div className="table-wrap border-0 rounded-none">
            <table className="data-table min-w-[720px]">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Started</th>
                  <th className="text-right">Seen</th>
                  <th className="text-right">New</th>
                  <th className="text-right">Updated</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="font-mono text-[10.5px] text-warm-grey">#{job.id}</td>
                    <td className="text-[11.5px] text-ink">{job.source_name}</td>
                    <td>
                      <Badge tone={job.status === "succeeded" ? "positive" : job.status === "failed" ? "critical" : job.status === "partial" ? "warning" : "muted"}>
                        {job.status}
                      </Badge>
                    </td>
                    <td className="tnum whitespace-nowrap text-[10.5px] text-warm-grey">{formatDateTime(job.started_at)}</td>
                    <td className="tnum text-right text-[11px]">{job.records_seen}</td>
                    <td className="tnum text-right text-[11px]">{job.records_created}</td>
                    <td className="tnum text-right text-[11px]">{job.records_updated}</td>
                    <td className="max-w-[200px] truncate text-[10.5px] text-crimson" title={job.error ?? ""}>{job.error ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="flex items-start gap-2 text-[10.5px] leading-relaxed text-warm-grey">
        <Icon name="info" size={12} className="mt-0.5 shrink-0" />
        Credentials for external providers are read from server environment variables and are never exposed to the browser or
        included in API responses.
      </p>
    </div>
  );
}
