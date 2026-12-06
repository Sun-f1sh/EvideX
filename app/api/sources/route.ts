import { json, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { all } from "@/lib/db";

export const runtime = "nodejs";

export const GET = route(async () => {
  await requirePermission("sources.read");
  const sources = await all<Record<string, unknown>>(
    `SELECT ds.id, ds.key, ds.name, ds.kind, ds.authority, ds.description, ds.base_url, ds.docs_url, ds.enabled, ds.syncable,
            ds.requires_key, ds.credential_env, ds.status, ds.coverage_note, ds.reliability, ds.rate_limit_note,
            ds.last_synced_at, ds.last_sync_status,
            (SELECT COUNT(*) FROM medicines m WHERE m.data_source_id = ds.id) AS medicine_count,
            (SELECT COUNT(*) FROM regulatory_alerts a WHERE a.data_source_id = ds.id) AS alert_count
       FROM data_sources ds ORDER BY ds.enabled DESC, ds.kind, ds.name`
  );
  const jobs = await all<Record<string, unknown>>(
    `SELECT j.id, j.source_id, ds.name AS source_name, ds.key AS source_key, j.status, j.triggered_by, j.started_at,
            j.finished_at, j.records_seen, j.records_created, j.records_updated, j.records_skipped, j.error
       FROM sync_jobs j JOIN data_sources ds ON ds.id = j.source_id ORDER BY j.id DESC LIMIT 30`
  );
  return json({
    sources: sources.map((source) => ({
      ...source,
      credentialConfigured: source.credential_env ? Boolean(process.env[String(source.credential_env)]) : false,
    })),
    jobs,
  });
});
