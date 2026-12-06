import type { Metadata } from "next";
import Link from "next/link";
import { all, one } from "@/lib/db";
import { PageHero } from "@/components/site/PageHero";
import { Badge, Card, EmptyState, LinkButton, type Tone } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/Icon";
import { SOURCE_KIND_META, formatDateTime, relativeTime } from "@/lib/format";

export const metadata: Metadata = {
  title: "Data sources",
  description:
    "The source register behind EvideX: what is connected, what is documented but unavailable, and how provenance and freshness are recorded.",
};

export const dynamic = "force-dynamic";

interface SourceRow {
  id: number;
  key: string;
  name: string;
  kind: string;
  authority: string;
  description: string;
  base_url: string | null;
  docs_url: string | null;
  enabled: number;
  syncable: number;
  requires_key: number;
  credential_env: string | null;
  status: string;
  coverage_note: string | null;
  reliability: string;
  rate_limit_note: string | null;
  last_synced_at: string | null;
  last_sync_status: string | null;
  medicine_count: number;
  alert_count: number;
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
  error: "Connection error",
  rate_limited: "Rate limited",
  no_api: "No public API",
  not_configured: "Not configured",
};

export default async function DataSourcesPage() {
  const sources = await all<SourceRow>(
    `SELECT ds.*,
            (SELECT COUNT(*) FROM medicines m WHERE m.data_source_id = ds.id) AS medicine_count,
            (SELECT COUNT(*) FROM regulatory_alerts a WHERE a.data_source_id = ds.id) AS alert_count
       FROM data_sources ds ORDER BY ds.enabled DESC, ds.kind, ds.name`
  );

  const jobs = await all<{
    id: number;
    source_name: string;
    status: string;
    started_at: string | null;
    finished_at: string | null;
    records_seen: number;
    records_created: number;
    records_updated: number;
    records_skipped: number;
    error: string | null;
  }>(
    `SELECT j.id, ds.name AS source_name, j.status, j.started_at, j.finished_at, j.records_seen, j.records_created,
            j.records_updated, j.records_skipped, j.error
       FROM sync_jobs j JOIN data_sources ds ON ds.id = j.source_id
      ORDER BY j.id DESC LIMIT 8`
  );

  const connected = sources.filter((source) => source.status === "connected" && source.enabled);
  const unavailable = sources.filter((source) => source.status === "no_api");
  const lastSync = await one<{ name: string; last_synced_at: string }>(
    `SELECT name, last_synced_at FROM data_sources WHERE last_synced_at IS NOT NULL ORDER BY last_synced_at DESC LIMIT 1`
  );

  return (
    <>
      <PageHero
        eyebrow="Data source register"
        title={<>Especially the sources we do not have.</>}
        description="A verification platform is only as honest as its source register. Each entry below states what the source is, how it is accessed, what it covers, and — where no public interface exists — that automated ingestion is not claimed."
        aside={
          <Card className="p-5">
            <p className="eyebrow">Current state</p>
            <dl className="mt-3 space-y-2.5 text-[12px]">
              <div className="flex justify-between gap-3">
                <dt className="text-warm-grey">Connected and enabled</dt>
                <dd className="tnum text-ink">{connected.length}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-warm-grey">Interface unavailable</dt>
                <dd className="tnum text-ink">{unavailable.length}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-warm-grey">Last recorded sync</dt>
                <dd className="text-right text-ink">{lastSync ? relativeTime(lastSync.last_synced_at) : "None"}</dd>
              </div>
            </dl>
            <p className="mt-3 border-t border-sand pt-3 text-[10.5px] leading-relaxed text-warm-grey">
              Status reflects the last recorded connection test or synchronisation. It is not a live indicator.
            </p>
          </Card>
        }
      />

      <div className="container-page py-14 lg:py-20">
        <section>
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Ingestion and reference coverage</p>
              <h2 className="mt-2 font-serif text-[26px] leading-tight text-ink">Source register</h2>
            </div>
            <LinkButton href="/login" variant="outline" size="sm">
              Manage sources
            </LinkButton>
          </div>

          <div className="mt-6 space-y-4">
            {sources.map((source) => {
              const kind = SOURCE_KIND_META[source.kind] ?? SOURCE_KIND_META.internal;
              return (
                <Card key={source.key} className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sand bg-parchment-light px-5 py-3.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-[18px] text-ink">{source.name}</h3>
                        <Badge tone={kind.tone}>{kind.label}</Badge>
                        {source.syncable ? <Badge tone="neutral">Sync enabled</Badge> : null}
                        {source.requires_key ? <Badge tone="muted">Key optional</Badge> : null}
                      </div>
                      <p className="mt-1 text-[11px] text-warm-grey">{source.authority}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={STATUS_TONE[source.status] ?? "muted"}>{STATUS_LABEL[source.status] ?? source.status}</Badge>
                      <Badge tone={source.enabled ? "neutral" : "muted"}>{source.enabled ? "Enabled" : "Disabled"}</Badge>
                    </div>
                  </div>
                  <div className="grid gap-6 p-5 lg:grid-cols-[1.4fr_1fr]">
                    <div>
                      <p className="text-[12.5px] leading-relaxed text-ink-deep/80">{source.description}</p>
                      <div className="mt-3 rounded border border-gold/25 bg-gold-soft/10 px-3.5 py-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7A5A20]">Coverage and limits</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-deep/80">{source.coverage_note ?? "No coverage note recorded."}</p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[11px] text-warm-grey">
                        <span className="tnum">Reliability: {source.reliability}</span>
                        <span className="tnum">Records: {source.medicine_count}</span>
                        <span className="tnum">Alerts: {source.alert_count}</span>
                        {source.credential_env ? <span>Credential env: {source.credential_env} (value never exposed)</span> : null}
                      </div>
                    </div>
                    <div className="rounded border border-sand/80 bg-parchment-light px-4 py-3">
                      <dl className="space-y-1.5 text-[11px]">
                        <div className="flex justify-between gap-3">
                          <dt className="text-warm-grey">Last synchronised</dt>
                          <dd className="text-right text-ink">{source.last_synced_at ? formatDateTime(source.last_synced_at) : "Never"}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-warm-grey">Last outcome</dt>
                          <dd className="text-ink">{source.last_sync_status ?? "—"}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-warm-grey">Rate limit</dt>
                          <dd className="max-w-[220px] text-right text-ink">{source.rate_limit_note ?? "—"}</dd>
                        </div>
                      </dl>
                      <div className="mt-3 flex flex-wrap gap-3 border-t border-sand pt-2.5 text-[11px]">
                        {source.docs_url ? (
                          <a href={source.docs_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-ink underline decoration-sand underline-offset-4">
                            Documentation <Icon name="external" size={11} />
                          </a>
                        ) : null}
                        {source.base_url ? (
                          <a href={source.base_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-ink underline decoration-sand underline-offset-4">
                            Endpoint <Icon name="external" size={11} />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="mt-14 border-t border-sand pt-10">
          <p className="eyebrow">Synchronisation history</p>
          <h2 className="mt-2 font-serif text-[24px] text-ink">Recent ingestion jobs</h2>
          <p className="mt-2 max-w-2xl text-[12.5px] leading-relaxed text-warm-grey">
            Every manual or scheduled run is recorded with counts, duration and the error that stopped it. A source is only
            described as fresh when a job actually completed.
          </p>
          <div className="mt-5">
            {jobs.length === 0 ? (
              <Card>
                <EmptyState
                  icon="sources"
                  title="No synchronisation jobs recorded"
                  description="An administrator can run a manual synchronisation from the admin console. Scheduled jobs appear here once they execute."
                  action={<LinkButton href="/login" variant="outline" size="sm">Open console</LinkButton>}
                />
              </Card>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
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
                        <td className="tnum font-mono text-[11px] text-warm-grey">#{job.id}</td>
                        <td className="text-[12px] text-ink">{job.source_name}</td>
                        <td>
                          <Badge
                            tone={
                              job.status === "succeeded"
                                ? "positive"
                                : job.status === "failed"
                                  ? "critical"
                                  : job.status === "partial"
                                    ? "warning"
                                    : "muted"
                            }
                          >
                            {job.status}
                          </Badge>
                        </td>
                        <td className="tnum text-[11.5px] text-warm-grey">{formatDateTime(job.started_at)}</td>
                        <td className="tnum text-right text-[11.5px]">{job.records_seen}</td>
                        <td className="tnum text-right text-[11.5px]">{job.records_created}</td>
                        <td className="tnum text-right text-[11.5px]">{job.records_updated}</td>
                        <td className="max-w-[220px] truncate text-[11px] text-crimson" title={job.error ?? ""}>
                          {job.error ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className="mt-14 grid gap-6 border-t border-sand pt-10 lg:grid-cols-2">
          <div className="rounded border border-sand bg-paper p-6">
            <p className="eyebrow">Provenance rules</p>
            <ul className="mt-3 space-y-2.5 text-[12.5px] leading-relaxed text-ink-deep/80">
              {[
                "Every ingested record stores its source, source URL, retrieval timestamp and original publication date where published.",
                "Records are deduplicated on the source's own identifier, so re-running a sync never duplicates an alert or label.",
                "A manual alert can never be marked official-source through the API; official-source status is reserved for ingestion from a documented interface.",
                "An absent record from any source is never treated as evidence of falsification.",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <Icon name="check" size={13} className="mt-0.5 shrink-0 text-olive" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-crimson/20 bg-crimson-muted/40 p-6">
            <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-crimson">Known gaps</p>
            <ul className="mt-3 space-y-2.5 text-[12.5px] leading-relaxed text-ink-deep/80">
              {[
                "CDSCO and NPPA (India) publish notices as documents and spreadsheets; no public machine-readable API is documented.",
                "WHO medical product alerts are web and PDF publications without a structured endpoint.",
                "openFDA covers the United States market only; it is not a substitute for the regulator in the product's market.",
                "Reference batch coverage remains partial regardless of source, which is why a missing batch is reported as unknown rather than adverse.",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-crimson" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-crimson/15 pt-3 text-[11.5px] leading-relaxed text-ink-deep/75">
              Operators with authorised access to a regulator or licensed dataset can connect it through a documented
              interface; the source schema and ingestion pipeline are already in place.
            </p>
          </div>
        </section>

        <p className="mt-10 text-[11px] text-warm-grey">
          <Link href="/how-it-works" className="link">Read how these sources are used in verification</Link>.
        </p>
      </div>
    </>
  );
}
