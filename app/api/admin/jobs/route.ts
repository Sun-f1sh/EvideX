import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { all, one } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { runSync } from "@/lib/sources";
import { z } from "zod";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  await requirePermission("system.jobs");
  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Number(params.get("page") ?? 1));
  const pageSize = 25;
  const clauses: string[] = [];
  const bindings: Array<string | number> = [];
  if (params.get("status") && params.get("status") !== "all") {
    clauses.push("j.status = ?");
    bindings.push(params.get("status") as string);
  }
  if (params.get("source") && params.get("source") !== "all") {
    clauses.push("ds.key = ?");
    bindings.push(params.get("source") as string);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

  const rows = await all<Record<string, unknown>>(
    `SELECT j.*, ds.name AS source_name, ds.key AS source_key, ds.syncable, ds.enabled,
            u.email AS actor_email
       FROM sync_jobs j JOIN data_sources ds ON ds.id = j.source_id LEFT JOIN users u ON u.id = j.actor_id
       ${where} ORDER BY j.id DESC LIMIT ? OFFSET ?`,
    ...bindings,
    pageSize,
    (page - 1) * pageSize
  );
  const total = await one<{ count: number }>(
    `SELECT COUNT(*) AS count FROM sync_jobs j JOIN data_sources ds ON ds.id = j.source_id ${where}`,
    ...bindings
  );
  return json({ rows, total: Number(total?.count ?? 0), page, pageSize });
});

const retrySchema = z.object({ jobId: z.number().int().positive() });

export const POST = route(async (request) => {
  const user = await requirePermission("sources.sync");
  const body = await parseBody(request, retrySchema);
  const job = await one<{ id: number; source_key: string; status: string }>(
    "SELECT j.id, ds.key AS source_key, j.status FROM sync_jobs j JOIN data_sources ds ON ds.id = j.source_id WHERE j.id = ?",
    body.jobId
  );
  if (!job) throw new ApiError(404, "Job not found.", "not_found");
  if (["queued", "running"].includes(job.status)) {
    throw new ApiError(409, "This job is still running.", "job_running");
  }
  const limit = rateLimit(`job-retry:${job.source_key}`, 3, 120_000);
  if (!limit.allowed) throw new ApiError(429, "Retries are rate limited for this source.", "rate_limited");

  const outcome = await runSync({
    sourceKey: job.source_key,
    triggeredBy: "manual",
    actorId: user.id,
    actorEmail: user.email,
    mode: "incremental",
  });

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "job.retried",
    entityType: "sync_job",
    entityId: job.id,
    metadata: { source: job.source_key, newJobId: outcome.jobId, status: outcome.status },
    ip: clientIp(request),
  });

  return json(outcome);
});
