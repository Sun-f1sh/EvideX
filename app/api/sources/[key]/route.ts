import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { one, run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { sourceUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";

type Context = { params: Promise<{ key: string }> };

export const PATCH = route<Context>(async (request, context) => {
  const user = await requirePermission("sources.manage");
  const { key } = await context.params;
  const source = await one<{ id: number; key: string; enabled: number; syncable: number; name: string; coverage_note: string | null }>(
    "SELECT id, key, enabled, syncable, name, coverage_note FROM data_sources WHERE key = ?",
    key
  );
  if (!source) throw new ApiError(404, "Data source not found.", "not_found");

  const body = await parseBody(request, sourceUpdateSchema);
  if (body.enabled && !source.syncable && source.key !== "nlm-rxnorm" && source.key !== "evidex-simulated") {
    throw new ApiError(400, "This source has no automated interface, so it cannot be enabled for ingestion.", "source_not_syncable");
  }

  await run(
    `UPDATE data_sources SET enabled = COALESCE(?, enabled), coverage_note = COALESCE(?, coverage_note),
            status = CASE WHEN ? IS NOT NULL AND ? = 1 THEN 'not_configured' ELSE status END, updated_at = datetime('now')
      WHERE id = ?`,
    body.enabled === undefined ? null : body.enabled ? 1 : 0,
    body.coverageNote ?? null,
    body.enabled === undefined ? null : body.enabled ? 1 : 0,
    body.enabled === undefined ? null : body.enabled ? 1 : 0,
    source.id
  );

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: body.enabled === undefined ? "source.updated" : body.enabled ? "source.enabled" : "source.disabled",
    entityType: "data_source",
    entityId: source.key,
    metadata: { enabled: body.enabled ?? source.enabled, coverageNoteChanged: body.coverageNote !== undefined },
    ip: clientIp(request),
  });

  return json({ updated: true });
});
