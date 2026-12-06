"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/client";
import { Badge, Button, Card, EmptyState, Field, Input, Textarea, type Tone } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { formatDateTime, number, relativeTime } from "@/lib/format";

interface Source {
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
  credentialConfigured: boolean;
  status: string;
  coverage_note: string | null;
  reliability: string;
  rate_limit_note: string | null;
  last_synced_at: string | null;
  last_sync_status: string | null;
  medicine_count: number;
  alert_count: number;
}

interface Job {
  id: number;
  source_name: string;
  source_key: string;
  status: string;
  triggered_by: string;
  started_at: string | null;
  finished_at: string | null;
  records_seen: number;
  records_created: number;
  records_updated: number;
  records_skipped: number;
  error: string | null;
}

const STATUS_TONE: Record<string, Tone> = {
  connected: "positive",
  error: "critical",
  rate_limited: "warning",
  no_api: "muted",
  not_configured: "muted",
};

const MANUALLY_ENABLEABLE = new Set(["nlm-rxnorm", "evidex-simulated"]);

export function AdminSourcesClient({ canManage, canSync }: { canManage: boolean; canSync: boolean }) {
  const toast = useToast();
  const [sources, setSources] = useState<Source[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editSource, setEditSource] = useState<Source | null>(null);
  const [coverage, setCoverage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ sources: Source[]; jobs: Job[] }>("/api/sources");
      setSources(result.sources);
      setJobs(result.jobs);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (key: string, action: "test" | "sync") => {
    setBusyKey(`${key}:${action}`);
    try {
      if (action === "test") {
        const result = await api<{ ok: boolean; status: string; message: string; latencyMs: number }>(`/api/sources/${key}/test`, { method: "POST" });
        toast.push({
          tone: result.ok ? "success" : "error",
          title: result.ok ? "Connection verified" : "Interface unavailable",
          message: result.message,
        });
      } else {
        const result = await api<{ status: string; seen: number; created: number; updated: number; skipped: number; error: string | null }>(
          `/api/sources/${key}/sync`,
          { method: "POST", body: JSON.stringify({ mode: "incremental" }) }
        );
        toast.push({
          tone: result.status === "failed" ? "error" : "success",
          title: `Synchronisation ${result.status}`,
          message: `${result.seen} seen · ${result.created} created · ${result.updated} updated · ${result.skipped} skipped${result.error ? ` · ${result.error}` : ""}`,
        });
      }
      await load();
    } catch (caught) {
      toast.push({ tone: "error", title: action === "test" ? "Test failed" : "Synchronisation rejected", message: errorMessage(caught) });
    } finally {
      setBusyKey(null);
    }
  };

  const toggle = async (source: Source) => {
    if (!canManage) return;
    setBusyKey(`${source.key}:toggle`);
    try {
      await api(`/api/sources/${source.key}`, { method: "PATCH", body: JSON.stringify({ enabled: !source.enabled }) });
      toast.push({ tone: "success", title: source.enabled ? "Source disabled" : "Source enabled" });
      await load();
    } catch (caught) {
      toast.push({ tone: "error", title: "Change rejected", message: errorMessage(caught) });
    } finally {
      setBusyKey(null);
    }
  };

  const retry = async (job: Job) => {
    setBusyKey(`job:${job.id}`);
    try {
      const result = await api<{ status: string; error: string | null }>("/api/admin/jobs", {
        method: "POST",
        body: JSON.stringify({ jobId: job.id }),
      });
      toast.push({
        tone: result.status === "failed" ? "error" : "success",
        title: `Retry ${result.status}`,
        message: result.error ?? "A new job was executed and recorded.",
      });
      await load();
    } catch (caught) {
      toast.push({ tone: "error", title: "Retry rejected", message: errorMessage(caught) });
    } finally {
      setBusyKey(null);
    }
  };

  const saveCoverage = async () => {
    if (!editSource) return;
    try {
      await api(`/api/sources/${editSource.key}`, { method: "PATCH", body: JSON.stringify({ coverageNote: coverage }) });
      toast.push({ tone: "success", title: "Coverage note updated" });
      setEditSource(null);
      await load();
    } catch (caught) {
      toast.push({ tone: "error", title: "Update rejected", message: errorMessage(caught) });
    }
  };

  if (loading) {
    return <div className="space-y-3">{[0, 1, 2].map((key) => <div key={key} className="skeleton h-28 w-full" />)}</div>;
  }

  return (
    <div className="space-y-4">
      {error ? <div className="rounded border border-crimson/25 bg-crimson-muted px-4 py-3 text-[12px] text-crimson">{error}</div> : null}

      <div className="grid gap-4 xl:grid-cols-2">
        {sources.map((source) => {
          const canEnable = source.syncable === 1 || MANUALLY_ENABLEABLE.has(source.key);
          return (
            <Card key={source.key} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-serif text-[17px] leading-snug text-ink">{source.name}</h2>
                  <p className="text-[10px] text-warm-grey">{source.authority} · <span className="font-mono">{source.key}</span></p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={STATUS_TONE[source.status] ?? "muted"}>{source.status.replace("_", " ")}</Badge>
                  <Badge tone={source.enabled ? "positive" : "muted"}>{source.enabled ? "Enabled" : "Disabled"}</Badge>
                  {source.requires_key ? (
                    <Badge tone={source.credentialConfigured ? "positive" : "warning"}>
                      {source.credentialConfigured ? "Key configured" : "Key absent"}
                    </Badge>
                  ) : null}
                </div>
              </div>

              <p className="mt-2 text-[11px] leading-relaxed text-ink-deep/80">{source.description}</p>
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-warm-grey">{source.coverage_note}</p>

              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-sand pt-2.5 text-[10.5px]">
                <div className="flex justify-between gap-2"><dt className="text-warm-grey">Records</dt><dd className="tnum text-ink">{number(source.medicine_count)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-warm-grey">Alerts</dt><dd className="tnum text-ink">{number(source.alert_count)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-warm-grey">Reliability</dt><dd className="text-ink">{source.reliability}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-warm-grey">Last sync</dt><dd className="text-ink">{source.last_synced_at ? relativeTime(source.last_synced_at) : "Never"}</dd></div>
                {source.rate_limit_note ? <div className="col-span-2 text-[10px] text-warm-grey">{source.rate_limit_note}</div> : null}
                {source.credential_env ? <div className="col-span-2 font-mono text-[9.5px] text-warm-grey">env: {source.credential_env}</div> : null}
              </dl>

              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-sand pt-3">
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyKey === `${source.key}:test`}
                  disabled={!canManage || busyKey !== null}
                  onClick={() => void act(source.key, "test")}
                  title={canManage ? undefined : "Requires sources.manage (Super Administrator)"}
                >
                  Test connection
                </Button>
                <Button
                  size="sm"
                  variant="ink"
                  loading={busyKey === `${source.key}:sync`}
                  disabled={!canSync || !source.enabled || !source.syncable || busyKey !== null}
                  onClick={() => void act(source.key, "sync")}
                  title={!source.syncable ? "No automated interface is available for this authority." : undefined}
                >
                  Synchronise now
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { setEditSource(source); setCoverage(source.coverage_note ?? ""); }}
                  disabled={!canManage}
                >
                  Coverage note
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={busyKey === `${source.key}:toggle`}
                  disabled={!canManage || !canEnable || busyKey !== null}
                  onClick={() => void toggle(source)}
                  title={!canEnable ? "This authority has no interface to enable." : undefined}
                >
                  {source.enabled ? "Disable" : "Enable"}
                </Button>
                {source.docs_url ? (
                  <a href={source.docs_url} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm ml-auto">
                    Documentation <Icon name="arrowUpRight" size={11} />
                  </a>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-warm-grey">Synchronisation log</p>
          <p className="text-[10.5px] text-warm-grey">Latest 30 jobs. Retry re-executes the source with a new job record.</p>
        </div>
        {jobs.length === 0 ? (
          <EmptyState compact icon="refresh" title="No jobs yet" description="Run a manual synchronisation or wait for the scheduler." />
        ) : (
          <div className="table-wrap border-0 rounded-none">
            <table className="data-table min-w-[900px]">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Trigger</th>
                  <th>Started</th>
                  <th className="text-right">Seen</th>
                  <th className="text-right">New</th>
                  <th className="text-right">Updated</th>
                  <th>Error</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="font-mono text-[10.5px] text-warm-grey">#{job.id}</td>
                    <td className="text-[11px] text-ink">{job.source_name}</td>
                    <td>
                      <Badge tone={job.status === "succeeded" ? "positive" : job.status === "failed" ? "critical" : job.status === "partial" ? "warning" : "muted"}>
                        {job.status}
                      </Badge>
                    </td>
                    <td className="text-[10.5px] text-warm-grey">{job.triggered_by}</td>
                    <td className="tnum whitespace-nowrap text-[10px] text-warm-grey">{formatDateTime(job.started_at)}</td>
                    <td className="tnum text-right text-[11px]">{job.records_seen}</td>
                    <td className="tnum text-right text-[11px]">{job.records_created}</td>
                    <td className="tnum text-right text-[11px]">{job.records_updated}</td>
                    <td className="max-w-[180px] truncate text-[10px] text-crimson" title={job.error ?? ""}>{job.error ?? "—"}</td>
                    <td className="text-right">
                      {job.status === "failed" && canSync ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busyKey !== null}
                          onClick={() => void retry(job)}
                        >
                          {busyKey === `job:${job.id}` ? "Retrying…" : "Retry"}
                        </button>
                      ) : (
                        <span className="text-[10px] text-warm-grey">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="text-[10.5px] leading-relaxed text-warm-grey">
        API keys are read from server environment variables. This interface never displays, returns or stores credential values; the
        environment variable name and whether it is present are shown instead.
      </p>

      <Modal
        open={Boolean(editSource)}
        onClose={() => setEditSource(null)}
        title="Coverage note"
        description="Displayed to all users on the data sources page. Describe precisely what the source does and does not cover."
        size="sm"
        footer={
          <>
            <Button size="sm" variant="outline" onClick={() => setEditSource(null)}>Cancel</Button>
            <Button size="sm" variant="gold" onClick={saveCoverage}>Save note</Button>
          </>
        }
      >
        <Field label="Coverage note" htmlFor="cov-note" hint="Up to 1000 characters.">
          <Textarea id="cov-note" rows={5} value={coverage} onChange={(event) => setCoverage(event.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}
