import { all, getConfig, one, run } from "./db";
import { audit } from "./audit";
import { normalizeName } from "./verification/text";

const USER_AGENT = "EvideX/1.0 (medicine intelligence platform; contact: data@evidex.local)";
const TIMEOUT_MS = 20_000;

export interface SourceRow {
  id: number;
  key: string;
  name: string;
  kind: "official" | "licensed" | "simulated" | "internal";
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
}

export interface SyncOutcome {
  jobId: number;
  status: "succeeded" | "failed" | "partial";
  seen: number;
  created: number;
  updated: number;
  skipped: number;
  error: string | null;
  durationMs: number;
}

function apiKey(): string | undefined {
  const value = process.env.OPENFDA_API_KEY?.trim();
  return value && value.length > 0 ? value : undefined;
}

function fdaUrl(base: string, params: Record<string, string>, includeKey = true): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const key = apiKey();
  // API keys must never be persisted into stored source URLs or exported reports.
  if (key && includeKey) url.searchParams.set("api_key", key);
  return url.toString();
}

function formatFdaDate(value: string | null | undefined): string | null {
  if (!value || value.length !== 8) return null;
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
}

function clip(value: string | null | undefined, length: number): string | null {
  if (!value) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length > length ? `${trimmed.slice(0, length - 1)}…` : trimmed;
}

async function fetchJson(url: string): Promise<{ ok: boolean; status: number; body: unknown; latencyMs: number }> {
  const started = Date.now();
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const latencyMs = Date.now() - started;
  let body: unknown = null;
  const text = await response.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 300) };
  }
  return { ok: response.ok, status: response.status, body, latencyMs };
}

export async function testSource(source: SourceRow): Promise<{ ok: boolean; status: string; message: string; latencyMs: number }> {
  if (source.key === "evidex-simulated") {
    const count = await one<{ count: number }>("SELECT COUNT(*) AS count FROM medicines WHERE data_source_id = ?", source.id);
    return {
      ok: true,
      status: "connected",
      message: `Local demonstration dataset available (${Number(count?.count ?? 0)} records). No network dependency.`,
      latencyMs: 0,
    };
  }

  if (source.key === "cdsco-india" || source.key === "nppa-india" || source.key === "who-alerts") {
    return {
      ok: false,
      status: "no_api",
      message:
        "No documented public machine-readable API is published by this authority. Automated ingestion is not claimed; records can only be entered manually with a traceable source URL.",
      latencyMs: 0,
    };
  }

  try {
    if (source.key === "fda-openfda-enforcement") {
      const result = await fetchJson(fdaUrl("https://api.fda.gov/drug/enforcement.json", { limit: "1" }));
      const body = result.body as { meta?: { results?: { total?: number } }; error?: { message?: string } };
      if (!result.ok) {
        return {
          ok: false,
          status: result.status === 429 ? "rate_limited" : "error",
          message: body?.error?.message ?? `openFDA responded with HTTP ${result.status}.`,
          latencyMs: result.latencyMs,
        };
      }
      const total = body?.meta?.results?.total ?? 0;
      return {
        ok: true,
        status: "connected",
        message: `openFDA enforcement endpoint reachable. ${total.toLocaleString("en-GB")} records published.${apiKey() ? " API key configured." : " No API key: shared public quota applies."}`,
        latencyMs: result.latencyMs,
      };
    }

    if (source.key === "fda-openfda-label") {
      const result = await fetchJson(fdaUrl("https://api.fda.gov/drug/label.json", { limit: "1" }));
      const body = result.body as { meta?: { results?: { total?: number } }; error?: { message?: string } };
      if (!result.ok) {
        return {
          ok: false,
          status: result.status === 429 ? "rate_limited" : "error",
          message: body?.error?.message ?? `openFDA responded with HTTP ${result.status}.`,
          latencyMs: result.latencyMs,
        };
      }
      const total = body?.meta?.results?.total ?? 0;
      return {
        ok: true,
        status: "connected",
        message: `openFDA label endpoint reachable. ${total.toLocaleString("en-GB")} label records published.`,
        latencyMs: result.latencyMs,
      };
    }

    if (source.key === "nlm-rxnorm") {
      const result = await fetchJson("https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=paracetamol&maxEntries=1");
      if (!result.ok) {
        return { ok: false, status: "error", message: `RxNorm responded with HTTP ${result.status}.`, latencyMs: result.latencyMs };
      }
      const body = result.body as { approximateGroup?: { candidate?: unknown[] } };
      const candidates = body?.approximateGroup?.candidate?.length ?? 0;
      return {
        ok: candidates > 0,
        status: candidates > 0 ? "connected" : "error",
        message:
          candidates > 0
            ? "RxNorm REST API reachable; name normalisation lookups are available."
            : "RxNorm responded but returned no candidates for the probe term.",
        latencyMs: result.latencyMs,
      };
    }

    return { ok: false, status: "no_api", message: "No integration is implemented for this source.", latencyMs: 0 };
  } catch (error) {
    return {
      ok: false,
      status: "error",
      message: `Connection failed: ${(error as Error).message}`,
      latencyMs: 0,
    };
  }
}

export async function lookupRxNorm(name: string): Promise<Array<{ name: string; rxcui: string }>> {
  const url = `https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${encodeURIComponent(name)}&maxEntries=5`;
  try {
    const result = await fetchJson(url);
    if (!result.ok) return [];
    const body = result.body as { approximateGroup?: { candidate?: Array<{ name?: string; rxcui?: string }> } };
    return (body?.approximateGroup?.candidate ?? [])
      .filter((candidate) => candidate.name && candidate.rxcui)
      .map((candidate) => ({ name: candidate.name as string, rxcui: candidate.rxcui as string }));
  } catch {
    return [];
  }
}

export async function sourceByKey(key: string): Promise<SourceRow | undefined> {
  return await one<SourceRow>("SELECT * FROM data_sources WHERE key = ?", key);
}

export async function updateSourceStatus(key: string, status: string, syncStatus?: string | null): Promise<void> {
  if (syncStatus === undefined) {
    await run("UPDATE data_sources SET status = ?, updated_at = datetime('now') WHERE key = ?", status, key);
  } else {
    await run(
      "UPDATE data_sources SET status = ?, last_sync_status = ?, last_synced_at = datetime('now'), updated_at = datetime('now') WHERE key = ?",
      status,
      syncStatus,
      key
    );
  }
}

export async function runningJobFor(sourceId: number) {
  return await one<{ id: number; started_at: string }>(
    "SELECT id, started_at FROM sync_jobs WHERE source_id = ? AND status IN ('queued','running') ORDER BY id DESC LIMIT 1",
    sourceId
  );
}

export interface EnforcementRecord {
  recall_number?: string;
  product_description?: string;
  product_type?: string;
  reason_for_recall?: string;
  classification?: string;
  report_date?: string;
  recall_initiation_date?: string;
  recalling_firm?: string;
  distribution_pattern?: string;
  product_quantity?: string;
  voluntary_mandated?: string;
  initial_firm_notification?: string;
  status?: string;
  city?: string;
  state?: string;
}

/**
 * openFDA's enforcement endpoint contains recall enforcement reports. Records
 * without a recall number are treated as general enforcement notices, never as
 * recalls. Alert type is never inferred from a medicine or label record.
 */
export function enforcementAlertType(record: EnforcementRecord): "recall" | "regulatory_notice" {
  if (record.recall_number) return "recall";
  return "regulatory_notice";
}

/**
 * Batch scope is taken only from an explicit lot/batch statement in the source
 * text. Nothing is guessed from product names or NDC values.
 */
export function explicitBatch(record: EnforcementRecord): string | null {
  const text = record.product_description ?? "";
  const match = text.match(/\b(?:lot|batch)\s*(?:#|no\.?|number)?\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9./-]{2,})\b/i);
  if (!match) return null;
  const value = match[1].replace(/[.,;:]+$/, "");
  // A batch/lot token must contain a digit. This avoids treating prose such as
  // "Product Batch Formula" as a batch identifier, while still accepting real
  // alphanumeric lot numbers.
  if (!value || !/\d/.test(value)) return null;
  if (/^(?:no|number|of|and|the|lot|batch|formula|tablet|capsule|syrup|solution|cream|gel|drops|powder|pack)$/i.test(value)) return null;
  return value;
}

export function evidenceCategoryFor(key: string): string {
  if (key === "fda-openfda-enforcement") return "enforcement";
  if (key === "fda-openfda-label") return "label";
  if (key === "nlm-rxnorm") return "terminology";
  if (key === "evidex-simulated") return "simulated";
  return "none";
}

interface LabelRecord {
  id?: string;
  set_id?: string;
  effective_time?: string;
  openfda?: {
    brand_name?: string[];
    generic_name?: string[];
    manufacturer_name?: string[];
    product_type?: string[];
    substance_name?: string[];
    route?: string[];
  };
  dosage_form?: string[];
  active_ingredient?: string[];
  description?: string[];
}

/** Runs a synchronisation job for one source and records the outcome. */
export async function runSync(options: {
  sourceKey: string;
  triggeredBy: "scheduler" | "manual";
  actorId?: number | null;
  actorEmail?: string | null;
  mode?: "incremental" | "full";
}): Promise<SyncOutcome> {
  const source = await sourceByKey(options.sourceKey);
  if (!source) throw new Error("Unknown data source.");
  if (!source.syncable) throw new Error("This source does not support scheduled synchronisation.");
  if (!source.enabled) throw new Error("Enable the source before synchronising.");
  // A crashed serverless invocation cannot leave a permanent running row.
  await run(
    `UPDATE sync_jobs SET status = 'failed', finished_at = datetime('now'),
            error = COALESCE(error, 'Recovered stale job (no progress for 15 minutes).')
      WHERE source_id = ? AND status IN ('queued','running') AND started_at < datetime('now','-15 minutes')`,
    source.id
  );
  if (await runningJobFor(source.id)) throw new Error("A synchronisation for this source is already running.");

  const settings = await getConfig<{ pageSize: number; maxRecordsPerRun: number }>("sync.settings", {
    pageSize: 100,
    maxRecordsPerRun: 400,
  });

  const startedAt = new Date();
  const jobId = (await run(
    "INSERT INTO sync_jobs (source_id, status, triggered_by, actor_id, started_at) VALUES (?, 'running', ?, ?, datetime('now'))",
    source.id,
    options.triggeredBy,
    options.actorId ?? null
  )).lastInsertRowid;

  let seen = 0;
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let error: string | null = null;
  let status: SyncOutcome["status"] = "succeeded";
  const logLines: string[] = [];
  const log = (message: string) => {
    logLines.push(`[${new Date().toISOString()}] ${message}`);
  };

  log(`Job ${jobId} started for ${source.name} (${options.mode ?? "incremental"}).`);

  try {
    if (options.sourceKey === "fda-openfda-enforcement") {
      const max = settings.maxRecordsPerRun;
      let skip = 0;
      while (seen < max) {
        const limit = Math.min(settings.pageSize, max - seen);
        const url = fdaUrl("https://api.fda.gov/drug/enforcement.json", { limit: String(limit), skip: String(skip) });
        const response = await fetchJson(url);
        const body = response.body as {
          results?: EnforcementRecord[];
          error?: { message?: string };
        };
        if (!response.ok) {
          if (skip === 0) throw new Error(body?.error?.message ?? `openFDA responded with HTTP ${response.status}`);
          status = "partial";
          error = `Page at offset ${skip} failed with HTTP ${response.status}`;
          log(error);
          break;
        }
        const results = body.results ?? [];
        log(`Fetched ${results.length} enforcement records at offset ${skip} in ${response.latencyMs} ms.`);
        if (!results.length) break;

        for (const record of results) {
          seen += 1;
          if (!record.recall_number || !record.product_description) {
            skipped += 1;
            continue;
          }
          const severity =
            record.classification === "Class I" ? "critical" : record.classification === "Class II" ? "high" : "medium";
          const publication = formatFdaDate(record.report_date) ?? formatFdaDate(record.recall_initiation_date);
          const existing = await one<{ id: number }>(
            "SELECT id FROM regulatory_alerts WHERE data_source_id = ? AND external_ref = ?",
            source.id,
            record.recall_number
          );
          const summaryParts = [
            record.reason_for_recall ? `Reason: ${record.reason_for_recall}` : "",
            record.distribution_pattern ? `Distribution: ${record.distribution_pattern}` : "",
            record.product_quantity ? `Quantity: ${record.product_quantity}` : "",
            record.voluntary_mandated ? `Initiation: ${record.voluntary_mandated}` : "",
            record.initial_firm_notification ? `Firm notification: ${record.initial_firm_notification}` : "",
            record.status ? `FDA status: ${record.status}` : "",
            explicitBatch(record) ? "Batch scope taken from an explicit lot/batch statement in the source text." : "The source does not state a batch scope in a structured field.",
          ].filter(Boolean);
          const batch = explicitBatch(record);
          const scope = batch ? "batch" : "unknown";
          const sourceUrl = fdaUrl("https://api.fda.gov/drug/enforcement.json", {
            search: `recall_number:"${record.recall_number}"`,
            limit: "1",
          }, false);

          if (existing) {
            if (options.mode === "full") {
              await run(
                `UPDATE regulatory_alerts SET title = ?, severity = ?, publication_date = ?, summary = ?, source_url = ?,
                        status = ?, scope = ?, batch_number = ?, retrieved_at = datetime('now'), last_checked_at = datetime('now'),
                        updated_at = datetime('now'), medicine_name = ?, manufacturer_name = ?, alert_type = ? WHERE id = ?`,
                `${record.classification ?? "Recall"} — ${clip(record.product_description, 120)}`,
                severity,
                publication,
                summaryParts.join(" "),
                sourceUrl,
                record.status === "Terminated" ? "archived" : "active",
                scope,
                batch,
                clip(record.product_description, 200),
                clip(record.recalling_firm, 160),
                enforcementAlertType(record),
                existing.id
              );
              updated += 1;
            } else {
              skipped += 1;
            }
          } else {
            await run(
              `INSERT INTO regulatory_alerts
                (title, alert_type, medicine_name, batch_number, manufacturer_name, authority, publication_date, severity,
                 scope, source_url, data_source_id, external_ref, status, verification_level, summary, retrieved_at, last_checked_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'official_source', ?, datetime('now'), datetime('now'))`,
              `${record.classification ?? "Recall"} — ${clip(record.product_description, 120)}`,
              enforcementAlertType(record),
              clip(record.product_description, 200),
              batch,
              clip(record.recalling_firm, 160),
              "U.S. Food and Drug Administration",
              publication,
              severity,
              scope,
              sourceUrl,
              source.id,
              record.recall_number,
              record.status === "Terminated" ? "archived" : "active",
              summaryParts.join(" ")
            );
            created += 1;
          }
        }

        skip += results.length;
        if (results.length < limit) break;
      }
    } else if (options.sourceKey === "fda-openfda-label") {
      const max = settings.maxRecordsPerRun;
      let skip = 0;
      while (seen < max) {
        const limit = Math.min(settings.pageSize, max - seen);
        const url = fdaUrl("https://api.fda.gov/drug/label.json", { limit: String(limit), skip: String(skip) });
        const response = await fetchJson(url);
        const body = response.body as { results?: LabelRecord[]; error?: { message?: string } };
        if (!response.ok) {
          if (skip === 0) throw new Error(body?.error?.message ?? `openFDA responded with HTTP ${response.status}`);
          status = "partial";
          error = `Page at offset ${skip} failed with HTTP ${response.status}`;
          log(error);
          break;
        }
        const results = body.results ?? [];
        log(`Fetched ${results.length} label records at offset ${skip} in ${response.latencyMs} ms.`);
        if (!results.length) break;

        for (const record of results) {
          seen += 1;
          const openfda = record.openfda ?? {};
          const name = openfda.brand_name?.[0] ?? openfda.generic_name?.[0] ?? null;
          if (!name || !record.id) {
            skipped += 1;
            continue;
          }
          const manufacturer = openfda.manufacturer_name?.[0] ?? null;
          const medicineName = clip(name, 160) ?? name;
          const composition = clip((record.active_ingredient ?? []).join("; ") || openfda.substance_name?.join("; ") || null, 400);
          const dosageForm = clip(record.dosage_form?.[0] ?? openfda.route?.[0] ?? null, 120);
          const published = formatFdaDate(record.effective_time) ?? null;
          const sourceUrl = fdaUrl("https://api.fda.gov/drug/label.json", { search: `id:"${record.id}"`, limit: "1" }, false);

          const existing = await one<{ id: number }>(
            "SELECT id FROM medicines WHERE data_source_id = ? AND source_ref = ?",
            source.id,
            record.id
          );

          let manufacturerId: number | null = null;
          if (manufacturer) {
            await run(
              "INSERT INTO manufacturers (name, normalized_name, country) VALUES (?, ?, 'United States') ON CONFLICT(normalized_name) DO NOTHING",
              manufacturer,
              normalizeName(manufacturer)
            );
            manufacturerId =
              (await one<{ id: number }>("SELECT id FROM manufacturers WHERE normalized_name = ?", normalizeName(manufacturer)))?.id ?? null;
          }

          const completeness = [medicineName, composition, dosageForm, manufacturer, published].filter(Boolean).length;
          const completenessPercent = Math.round((completeness / 8) * 100);

          if (existing) {
            if (options.mode === "full") {
              await run(
                `UPDATE medicines SET name = ?, brand = ?, normalized_name = ?, composition = ?, dosage_form = ?,
                        manufacturer_id = ?, description = ?, published_at = ?, last_updated_at = datetime('now'),
                        completeness = ?, source_url = ?, retrieved_at = datetime('now'), updated_at = datetime('now')
                  WHERE id = ?`,
                medicineName,
                clip(openfda.brand_name?.[0] ?? null, 120),
                normalizeName(medicineName),
                composition,
                dosageForm,
                manufacturerId,
                "Product label metadata published by the U.S. FDA through openFDA. Label presence does not confirm pack authenticity.",
                published,
                completenessPercent,
                sourceUrl,
                existing.id
              );
              updated += 1;
            } else {
              skipped += 1;
            }
          } else {
            await run(
              `INSERT INTO medicines
                (name, brand, normalized_name, composition, strength, dosage_form, manufacturer_id, category, record_type,
                 status, description, data_source_id, source_url, source_ref, retrieved_at, published_at, last_updated_at, completeness)
               VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 'official', 'active', ?, ?, ?, ?, datetime('now'), ?, datetime('now'), ?)`,
              medicineName,
              clip(openfda.brand_name?.[0] ?? null, 120),
              normalizeName(medicineName),
              composition,
              dosageForm,
              manufacturerId,
              clip(openfda.product_type?.[0] ?? null, 120),
              "Product label metadata published by the U.S. FDA through openFDA. Label presence does not confirm pack authenticity.",
              source.id,
              sourceUrl,
              record.id,
              published,
              completenessPercent
            );
            created += 1;
          }
        }

        skip += results.length;
        if (results.length < limit) break;
      }
    } else {
      throw new Error("Synchronisation is not implemented for this source.");
    }

    if (seen === 0 && !error) error = "The source returned no records.";
    if (seen === 0 && !error) status = "partial";
  } catch (caught) {
    status = "failed";
    error = (caught as Error).message;
    log(`Failed: ${error}`);
  }

  const durationMs = Date.now() - startedAt.getTime();
  log(`Finished with status=${status} seen=${seen} created=${created} updated=${updated} skipped=${skipped}.`);

  await run(
    `UPDATE sync_jobs SET status = ?, finished_at = datetime('now'), records_seen = ?, records_created = ?, records_updated = ?,
            records_skipped = ?, error = ?, log = ? WHERE id = ?`,
    status,
    seen,
    created,
    updated,
    skipped,
    error,
    logLines.join("\n").slice(0, 20000),
    jobId
  );

  await run(
    `UPDATE data_sources SET status = ?, last_sync_status = ?, last_synced_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?`,
    status === "failed" ? "error" : "connected",
    status,
    source.id
  );

  await audit({
    actorId: options.actorId ?? null,
    actorEmail: options.actorEmail ?? null,
    action: "source.synchronised",
    entityType: "data_source",
    entityId: source.key,
    metadata: { jobId, status, seen, created, updated, skipped, error, mode: options.mode ?? "incremental" },
  });

  return { jobId, status, seen, created, updated, skipped, error, durationMs };
}

export async function syncableSources(): Promise<SourceRow[]> {
  return await all<SourceRow>("SELECT * FROM data_sources WHERE enabled = 1 AND syncable = 1 ORDER BY id");
}
