import { all, one, run } from "./db";

export interface AuditEntry {
  actorId?: number | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}

/** Audit rows are append-only: no update or delete path exists in the application. */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    const metadata = sanitize(entry.metadata ?? {});
    await run(
      "INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, metadata_json, ip) VALUES (?, ?, ?, ?, ?, ?, ?)",
      entry.actorId ?? null,
      entry.actorEmail ?? null,
      entry.action,
      entry.entityType,
      entry.entityId === undefined || entry.entityId === null ? null : String(entry.entityId),
      JSON.stringify(metadata).slice(0, 4000),
      entry.ip ?? null
    );
  } catch (error) {
    // Auditing must not break the request, but never fail silently in the log.
    console.error("[evidex] audit write failed", (error as Error).message);
  }
}

const SENSITIVE = /pass(word)?|secret|token|key|credential|authorization/i;

function sanitize(value: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE.test(key)) {
      output[key] = "[redacted]";
    } else if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      output[key] = sanitize(entry as Record<string, unknown>);
    } else {
      output[key] = entry;
    }
  }
  return output;
}

export interface AuditRow {
  id: number;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata_json: string;
  ip: string | null;
  created_at: string;
}

export async function queryAudit(options: { search?: string; action?: string; limit: number; offset: number }) {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (options.search) {
    clauses.push("(action LIKE ? OR entity_type LIKE ? OR actor_email LIKE ? OR entity_id LIKE ?)");
    const term = `%${options.search}%`;
    params.push(term, term, term, term);
  }
  if (options.action) {
    clauses.push("action = ?");
    params.push(options.action);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await all<AuditRow>(
    `SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    ...params,
    options.limit,
    options.offset
  );
  const total = await one<{ count: number }>(`SELECT COUNT(*) AS count FROM audit_logs ${where}`, ...params);
  return { rows, total: Number(total?.count ?? 0) };
}
