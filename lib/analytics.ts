import { all, databaseFile, getConfig, one } from "./db";
import fs from "node:fs";

export interface SeriesPoint {
  label: string;
  values: Record<string, number>;
}

export interface DashboardSnapshot {
  counts: {
    medicines: number;
    medicinesOfficial: number;
    medicinesSimulated: number;
    verifications: number;
    matches: number;
    concerns: number;
    officialAlerts: number;
    activeAlerts: number;
    unverified: number;
    scans: number;
    scans30d: number;
    avgOcrConfidence: number;
    sourcesEnabled: number;
    sourcesTotal: number;
  };
  classification: Array<{ classification: string; count: number }>;
  trend: SeriesPoint[];
  recent: Array<{
    id: number;
    public_id: string;
    created_at: string;
    classification: string;
    matched_name: string | null;
    input_json: string;
    user_name: string | null;
  }>;
  recentMedicines: Array<{
    id: number;
    name: string;
    record_type: string;
    updated_at: string;
    completeness: number;
    manufacturer_name: string | null;
  }>;
  sources: Array<{
    key: string;
    name: string;
    status: string;
    enabled: number;
    last_synced_at: string | null;
    last_sync_status: string | null;
    reliability: string;
    kind: string;
  }>;
  lastSync: { name: string; last_synced_at: string } | null;
  activity: Array<{ date: string; count: number }>;
}

function daySeries(days: number): string[] {
  const output: string[] = [];
  const now = new Date();
  for (let index = days - 1; index >= 0; index -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - index));
    output.push(date.toISOString().slice(0, 10));
  }
  return output;
}

export function dashboardSnapshot(): DashboardSnapshot {
  const counts = one<{
    medicines: number;
    medicinesOfficial: number;
    medicinesSimulated: number;
    verifications: number;
    matches: number;
    concerns: number;
    officialAlerts: number;
    activeAlerts: number;
    unverified: number;
    scans: number;
    scans30d: number;
    avgOcrConfidence: number | null;
    sourcesEnabled: number;
    sourcesTotal: number;
  }>(
    `SELECT
      (SELECT COUNT(*) FROM medicines WHERE status = 'active') AS medicines,
      (SELECT COUNT(*) FROM medicines WHERE status = 'active' AND record_type = 'official') AS medicinesOfficial,
      (SELECT COUNT(*) FROM medicines WHERE status = 'active' AND record_type = 'simulated') AS medicinesSimulated,
      (SELECT COUNT(*) FROM verification_requests) AS verifications,
      (SELECT COUNT(*) FROM verification_requests WHERE matched_medicine_id IS NOT NULL) AS matches,
      (SELECT COUNT(*) FROM verification_requests WHERE classification = 'potential_concern') AS concerns,
      (SELECT COUNT(*) FROM verification_requests WHERE classification = 'unverified_reference') AS unverified,
      (SELECT COUNT(*) FROM regulatory_alerts WHERE status = 'active') AS activeAlerts,
      (SELECT COUNT(*) FROM regulatory_alerts WHERE status = 'active' AND verification_level = 'official_source') AS officialAlerts,
      (SELECT COUNT(*) FROM ocr_scans) AS scans,
      (SELECT COUNT(*) FROM ocr_scans WHERE created_at >= datetime('now', '-30 days')) AS scans30d,
      (SELECT AVG(confidence) FROM ocr_scans WHERE status = 'processed') AS avgOcrConfidence,
      (SELECT COUNT(*) FROM data_sources WHERE enabled = 1) AS sourcesEnabled,
      (SELECT COUNT(*) FROM data_sources) AS sourcesTotal`
  );

  const classification = all<{ classification: string; count: number }>(
    `SELECT classification, COUNT(*) AS count FROM verification_requests GROUP BY classification ORDER BY count DESC`
  );

  const days = daySeries(14);
  const trendRows = all<{ date: string; classification: string; count: number }>(
    `SELECT date(created_at) AS date, classification, COUNT(*) AS count
       FROM verification_requests
      WHERE created_at >= datetime('now', '-14 days')
      GROUP BY date(created_at), classification`
  );
  const trend = days.map((date) => {
    const values: Record<string, number> = {
      official_alert: 0,
      potential_concern: 0,
      no_alert_found: 0,
      unverified_reference: 0,
      insufficient_information: 0,
    };
    for (const row of trendRows) {
      if (row.date === date) values[row.classification] = Number(row.count);
    }
    return { label: date, values };
  });

  const activityRows = all<{ date: string; count: number }>(
    `SELECT date(created_at) AS date, COUNT(*) AS count FROM verification_requests
      WHERE created_at >= datetime('now', '-30 days') GROUP BY date(created_at)`
  );
  const activity = daySeries(30).map((date) => ({
    date,
    count: Number(activityRows.find((row) => row.date === date)?.count ?? 0),
  }));

  const recent = all<DashboardSnapshot["recent"][number]>(
    `SELECT v.id, v.public_id, v.created_at, v.classification,
            CASE WHEN EXISTS (SELECT 1 FROM verification_annotations a WHERE a.request_id = v.id AND a.reverted_at IS NULL)
                 THEN NULL ELSE v.matched_name END AS matched_name,
            v.input_json, u.name AS user_name
       FROM verification_requests v LEFT JOIN users u ON u.id = v.user_id
      ORDER BY v.id DESC LIMIT 6`
  );

  const recentMedicines = all<DashboardSnapshot["recentMedicines"][number]>(
    `SELECT m.id, m.name, m.record_type, m.updated_at, m.completeness, man.name AS manufacturer_name
       FROM medicines m LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
      WHERE m.status = 'active' ORDER BY m.updated_at DESC, m.id DESC LIMIT 6`
  );

  const sources = all<DashboardSnapshot["sources"][number]>(
    `SELECT key, name, status, enabled, last_synced_at, last_sync_status, reliability, kind FROM data_sources ORDER BY kind, name`
  );

  const lastSync = one<{ name: string; last_synced_at: string }>(
    `SELECT name, last_synced_at FROM data_sources
      WHERE last_synced_at IS NOT NULL AND last_sync_status IN ('succeeded','partial','seeded')
      ORDER BY last_synced_at DESC LIMIT 1`
  );

  return {
    counts: {
      medicines: Number(counts?.medicines ?? 0),
      medicinesOfficial: Number(counts?.medicinesOfficial ?? 0),
      medicinesSimulated: Number(counts?.medicinesSimulated ?? 0),
      verifications: Number(counts?.verifications ?? 0),
      matches: Number(counts?.matches ?? 0),
      concerns: Number(counts?.concerns ?? 0),
      officialAlerts: Number(counts?.officialAlerts ?? 0),
      activeAlerts: Number(counts?.activeAlerts ?? 0),
      unverified: Number(counts?.unverified ?? 0),
      scans: Number(counts?.scans ?? 0),
      scans30d: Number(counts?.scans30d ?? 0),
      avgOcrConfidence: Math.round(Number(counts?.avgOcrConfidence ?? 0)),
      sourcesEnabled: Number(counts?.sourcesEnabled ?? 0),
      sourcesTotal: Number(counts?.sourcesTotal ?? 0),
    },
    classification,
    trend,
    recent,
    recentMedicines,
    sources,
    lastSync: lastSync ?? null,
    activity,
  };
}

export interface AnalyticsSnapshot {
  range: { from: string; to: string; days: number };
  totals: { verifications: number; matches: number; concerns: number; officialAlerts: number; scans: number };
  volume: Array<{ date: string; total: number }>;
  outcomes: Array<{ classification: string; count: number }>;
  alertTrend: Array<{ month: string; official: number; other: number }>;
  topMedicines: Array<{ name: string; count: number }>;
  manufacturers: Array<{ name: string; count: number }>;
  expiryFindings: number;
  ocrBuckets: Array<{ bucket: string; count: number }>;
  completeness: Array<{ bucket: string; count: number }>;
  recordTypes: Array<{ record_type: string; count: number }>;
  freshness: Array<{ name: string; last_synced_at: string | null; status: string }>;
  weekday: Array<{ day: string; count: number }>;
  minSampleCaveat: string;
}

export function analyticsSnapshot(from: string, to: string): AnalyticsSnapshot {
  const dayCount = Math.max(1, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1);
  const totals = one<{
    verifications: number;
    matches: number;
    concerns: number;
    officialAlerts: number;
    scans: number;
  }>(
    `SELECT
      (SELECT COUNT(*) FROM verification_requests WHERE date(created_at) BETWEEN date(?) AND date(?)) AS verifications,
      (SELECT COUNT(*) FROM verification_requests WHERE date(created_at) BETWEEN date(?) AND date(?) AND matched_medicine_id IS NOT NULL) AS matches,
      (SELECT COUNT(*) FROM verification_requests WHERE date(created_at) BETWEEN date(?) AND date(?) AND classification = 'potential_concern') AS concerns,
      (SELECT COUNT(*) FROM verification_requests WHERE date(created_at) BETWEEN date(?) AND date(?) AND classification = 'official_alert') AS officialAlerts,
      (SELECT COUNT(*) FROM ocr_scans WHERE date(created_at) BETWEEN date(?) AND date(?)) AS scans`,
    from,
    to,
    from,
    to,
    from,
    to,
    from,
    to,
    from,
    to
  );

  const volumeRows = all<{ date: string; count: number }>(
    `SELECT date(created_at) AS date, COUNT(*) AS count FROM verification_requests
      WHERE date(created_at) BETWEEN date(?) AND date(?) GROUP BY date(created_at)`,
    from,
    to
  );
  const volume: Array<{ date: string; total: number }> = [];
  const start = Date.parse(`${from}T00:00:00Z`);
  for (let offset = 0; offset < Math.min(dayCount, 400); offset += 1) {
    const date = new Date(start + offset * 86_400_000).toISOString().slice(0, 10);
    volume.push({ date, total: Number(volumeRows.find((row) => row.date === date)?.count ?? 0) });
  }

  const outcomes = all<{ classification: string; count: number }>(
    `SELECT classification, COUNT(*) AS count FROM verification_requests
      WHERE date(created_at) BETWEEN date(?) AND date(?) GROUP BY classification ORDER BY count DESC`,
    from,
    to
  );

  const alertTrend = all<{ month: string; official: number; other: number }>(
    `SELECT substr(COALESCE(publication_date, created_at), 1, 7) AS month,
            SUM(CASE WHEN verification_level = 'official_source' THEN 1 ELSE 0 END) AS official,
            SUM(CASE WHEN verification_level != 'official_source' THEN 1 ELSE 0 END) AS other
       FROM regulatory_alerts
      WHERE COALESCE(publication_date, created_at) IS NOT NULL
      GROUP BY month ORDER BY month DESC LIMIT 12`
  ).reverse();

  const topMedicines = all<{ name: string; count: number }>(
    `SELECT COALESCE(
              CASE WHEN EXISTS (SELECT 1 FROM verification_annotations a WHERE a.request_id = verification_requests.id AND a.reverted_at IS NULL)
                   THEN NULL ELSE matched_name END,
              json_extract(input_json, '$.name'), 'Unspecified') AS name, COUNT(*) AS count
       FROM verification_requests WHERE date(created_at) BETWEEN date(?) AND date(?)
      GROUP BY 1 ORDER BY count DESC LIMIT 8`,
    from,
    to
  );

  const manufacturers = all<{ manufacturer_name: string; count: number }>(
    `SELECT COALESCE(man.name, 'Unattributed') AS manufacturer_name, COUNT(*) AS count
       FROM medicines m LEFT JOIN manufacturers man ON man.id = m.manufacturer_id
      WHERE m.status = 'active' GROUP BY 1 ORDER BY count DESC LIMIT 8`
  ).map((row) => ({ name: row.manufacturer_name, count: Number(row.count) }));

  const expiryFindings = Number(
    one<{ count: number }>(
      `SELECT COUNT(*) AS count FROM verification_findings f JOIN verification_requests v ON v.id = f.request_id
        WHERE f.field = 'expiresOn' AND f.status = 'conflict' AND date(v.created_at) BETWEEN date(?) AND date(?)`,
      from,
      to
    )?.count ?? 0
  );

  const ocrBuckets = all<{ bucket: string; count: number }>(
    `SELECT CASE
              WHEN confidence >= 90 THEN '90–100'
              WHEN confidence >= 75 THEN '75–89'
              WHEN confidence >= 60 THEN '60–74'
              WHEN confidence >= 40 THEN '40–59'
              ELSE 'Below 40'
            END AS bucket,
            COUNT(*) AS count
       FROM ocr_scans WHERE status = 'processed' AND date(created_at) BETWEEN date(?) AND date(?)
      GROUP BY bucket`,
    from,
    to
  );
  const bucketOrder = ["90–100", "75–89", "60–74", "40–59", "Below 40"];
  const orderedOcr = bucketOrder.map((bucket) => ({
    bucket,
    count: Number(ocrBuckets.find((row) => row.bucket === bucket)?.count ?? 0),
  }));

  const completenessRows = all<{ bucket: string; count: number }>(
    `SELECT CASE
              WHEN completeness >= 80 THEN '80–100'
              WHEN completeness >= 60 THEN '60–79'
              WHEN completeness >= 40 THEN '40–59'
              ELSE 'Below 40'
            END AS bucket, COUNT(*) AS count
       FROM medicines WHERE status = 'active' GROUP BY bucket`
  );
  const completeness = ["80–100", "60–79", "40–59", "Below 40"].map((bucket) => ({
    bucket,
    count: Number(completenessRows.find((row) => row.bucket === bucket)?.count ?? 0),
  }));

  const recordTypes = all<{ record_type: string; count: number }>(
    `SELECT record_type, COUNT(*) AS count FROM medicines WHERE status = 'active' GROUP BY record_type ORDER BY count DESC`
  );

  const freshness = all<{ name: string; last_synced_at: string | null; status: string }>(
    `SELECT name, last_synced_at, status FROM data_sources ORDER BY last_synced_at DESC`
  );

  const weekdayRows = all<{ day: string; count: number }>(
    `SELECT strftime('%w', created_at) AS day, COUNT(*) AS count FROM verification_requests
      WHERE date(created_at) BETWEEN date(?) AND date(?) GROUP BY day`,
    from,
    to
  );
  const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const weekday = weekdayNames.map((day, index) => ({
    day,
    count: Number(weekdayRows.find((row) => Number(row.day) === index)?.count ?? 0),
  }));

  const total = Number(totals?.verifications ?? 0);

  return {
    range: { from, to, days: dayCount },
    totals: {
      verifications: total,
      matches: Number(totals?.matches ?? 0),
      concerns: Number(totals?.concerns ?? 0),
      officialAlerts: Number(totals?.officialAlerts ?? 0),
      scans: Number(totals?.scans ?? 0),
    },
    volume,
    outcomes,
    alertTrend,
    topMedicines,
    manufacturers,
    expiryFindings,
    ocrBuckets: orderedOcr,
    completeness,
    recordTypes,
    freshness,
    weekday,
    minSampleCaveat:
      total < 30
        ? "Fewer than 30 verifications fall in this range. Treat these figures as descriptive counts, not as a rate or trend."
        : "Figures describe platform usage and stored records only. They must not be read as the prevalence of counterfeit medicines.",
  };
}

export interface AdminSnapshot {
  users: { total: number; active: number; suspended: number; admins: number; new7d: number };
  medicines: { total: number; active: number; archived: number; official: number; simulated: number };
  verifications: { total: number; last24h: number; last7d: number };
  alerts: { total: number; active: number; official: number; simulated: number; draft: number };
  sources: { total: number; enabled: number; failing: number; unsynced: number };
  jobs: { failed7d: number; running: number; succeeded7d: number };
  audit: Array<{
    id: number;
    action: string;
    entity_type: string;
    entity_id: string | null;
    actor_email: string | null;
    created_at: string;
  }>;
  recentJobs: Array<{
    id: number;
    source_name: string;
    status: string;
    started_at: string | null;
    finished_at: string | null;
    error: string | null;
  }>;
  health: {
    databaseBytes: number;
    walBytes: number;
    pageCount: number;
    freelist: number;
    tables: number;
    integrity: string;
  };
  activity: Array<{ date: string; count: number }>;
  sourceRows: Array<{ key: string; name: string; status: string; last_synced_at: string | null; last_sync_status: string | null }>;
}

export function adminSnapshot(): AdminSnapshot {
  const users = one<{ total: number; active: number; suspended: number; admins: number; new7d: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended,
            SUM(CASE WHEN r.rank >= 40 THEN 1 ELSE 0 END) AS admins,
            SUM(CASE WHEN u.created_at >= datetime('now','-7 days') THEN 1 ELSE 0 END) AS new7d
       FROM users u JOIN roles r ON r.id = u.role_id`
  );
  const medicines = one<{ total: number; active: number; archived: number; official: number; simulated: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN status = 'archived' THEN 1 ELSE 0 END) AS archived,
            SUM(CASE WHEN record_type = 'official' THEN 1 ELSE 0 END) AS official,
            SUM(CASE WHEN record_type = 'simulated' THEN 1 ELSE 0 END) AS simulated
       FROM medicines`
  );
  const verifications = one<{ total: number; last24h: number; last7d: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN created_at >= datetime('now','-1 day') THEN 1 ELSE 0 END) AS last24h,
            SUM(CASE WHEN created_at >= datetime('now','-7 days') THEN 1 ELSE 0 END) AS last7d
       FROM verification_requests`
  );
  const alerts = one<{ total: number; active: number; official: number; simulated: number; draft: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN verification_level = 'official_source' THEN 1 ELSE 0 END) AS official,
            SUM(CASE WHEN verification_level = 'simulated' THEN 1 ELSE 0 END) AS simulated,
            SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft
       FROM regulatory_alerts`
  );
  const sources = one<{ total: number; enabled: number; failing: number; unsynced: number }>(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled,
            SUM(CASE WHEN status IN ('error','rate_limited') THEN 1 ELSE 0 END) AS failing,
            SUM(CASE WHEN syncable = 1 AND last_synced_at IS NULL THEN 1 ELSE 0 END) AS unsynced
       FROM data_sources`
  );
  const jobs = one<{ failed7d: number; running: number; succeeded7d: number }>(
    `SELECT SUM(CASE WHEN status = 'failed' AND created_at >= datetime('now','-7 days') THEN 1 ELSE 0 END) AS failed7d,
            SUM(CASE WHEN status IN ('queued','running') THEN 1 ELSE 0 END) AS running,
            SUM(CASE WHEN status IN ('succeeded','partial') AND created_at >= datetime('now','-7 days') THEN 1 ELSE 0 END) AS succeeded7d
       FROM sync_jobs`
  );
  const audit = all<AdminSnapshot["audit"][number]>(
    `SELECT id, action, entity_type, entity_id, actor_email, created_at FROM audit_logs ORDER BY id DESC LIMIT 10`
  );
  const recentJobs = all<AdminSnapshot["recentJobs"][number]>(
    `SELECT j.id, ds.name AS source_name, j.status, j.started_at, j.finished_at, j.error
       FROM sync_jobs j JOIN data_sources ds ON ds.id = j.source_id
      ORDER BY j.id DESC LIMIT 8`
  );
  const activityRows = all<{ date: string; count: number }>(
    `SELECT date(created_at) AS date, COUNT(*) AS count FROM verification_requests
      WHERE created_at >= datetime('now','-14 days') GROUP BY date(created_at)`
  );
  const activity = daySeries(14).map((date) => ({ date, count: Number(activityRows.find((row) => row.date === date)?.count ?? 0) }));

  let integrity = "unknown";
  let pageCount = 0;
  let freelist = 0;
  let databaseBytes = 0;
  let walBytes = 0;
  try {
    const check = one<Record<string, string>>("PRAGMA integrity_check");
    integrity = check ? String(Object.values(check)[0]) : "unknown";
    const pages = one<{ page_count: number; freelist_count: number }>("PRAGMA page_count");
    const free = one<{ freelist_count: number }>("PRAGMA freelist_count");
    pageCount = Number((pages as unknown as { page_count?: number })?.page_count ?? 0);
    freelist = Number(free?.freelist_count ?? 0);
    const file = databaseFile();
    databaseBytes = fs.existsSync(file) ? fs.statSync(file).size : 0;
    walBytes = fs.existsSync(`${file}-wal`) ? fs.statSync(`${file}-wal`).size : 0;
  } catch {
    integrity = "unavailable";
  }
  const tables = Number(
    one<{ count: number }>("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")?.count ?? 0
  );

  const sourceRows = all<{ key: string; name: string; status: string; last_synced_at: string | null; last_sync_status: string | null }>(
    `SELECT key, name, status, last_synced_at, last_sync_status FROM data_sources ORDER BY enabled DESC, name`
  );

  return {
    users: {
      total: Number(users?.total ?? 0),
      active: Number(users?.active ?? 0),
      suspended: Number(users?.suspended ?? 0),
      admins: Number(users?.admins ?? 0),
      new7d: Number(users?.new7d ?? 0),
    },
    medicines: {
      total: Number(medicines?.total ?? 0),
      active: Number(medicines?.active ?? 0),
      archived: Number(medicines?.archived ?? 0),
      official: Number(medicines?.official ?? 0),
      simulated: Number(medicines?.simulated ?? 0),
    },
    verifications: {
      total: Number(verifications?.total ?? 0),
      last24h: Number(verifications?.last24h ?? 0),
      last7d: Number(verifications?.last7d ?? 0),
    },
    alerts: {
      total: Number(alerts?.total ?? 0),
      active: Number(alerts?.active ?? 0),
      official: Number(alerts?.official ?? 0),
      simulated: Number(alerts?.simulated ?? 0),
      draft: Number(alerts?.draft ?? 0),
    },
    sources: {
      total: Number(sources?.total ?? 0),
      enabled: Number(sources?.enabled ?? 0),
      failing: Number(sources?.failing ?? 0),
      unsynced: Number(sources?.unsynced ?? 0),
    },
    jobs: {
      failed7d: Number(jobs?.failed7d ?? 0),
      running: Number(jobs?.running ?? 0),
      succeeded7d: Number(jobs?.succeeded7d ?? 0),
    },
    audit,
    recentJobs,
    health: { databaseBytes, walBytes, pageCount, freelist, tables, integrity },
    activity,
    sourceRows,
  };
}

export function exportRows(from: string, to: string, userId?: number | null) {
  const scoped = typeof userId === "number";
  return all<{
    public_id: string;
    created_at: string;
    classification: string;
    evidence_level: string | null;
    engine_version: string | null;
    matched_name: string | null;
    input_json: string;
    summary: string;
  }>(
    `SELECT public_id, created_at, classification, evidence_level, engine_version,
            CASE WHEN EXISTS (SELECT 1 FROM verification_annotations a WHERE a.request_id = verification_requests.id AND a.reverted_at IS NULL)
                 THEN NULL ELSE matched_name END AS matched_name,
            input_json, summary
       FROM verification_requests WHERE date(created_at) BETWEEN date(?) AND date(?)
       ${scoped ? "AND user_id = ?" : ""} ORDER BY id DESC`,
    ...(scoped ? [from, to, userId as number] : [from, to])
  );
}

export function serverSettings() {
  return {
    thresholds: getConfig("verification.thresholds", {}),
    retention: getConfig<{ verificationMonths: number; ocrMonths: number }>("retention.settings", {
      verificationMonths: 0,
      ocrMonths: 6,
    }),
  };
}
