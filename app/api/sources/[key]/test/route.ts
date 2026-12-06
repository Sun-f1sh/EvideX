import { audit } from "@/lib/audit";
import { clientIp, json, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { sourceByKey, testSource, updateSourceStatus } from "@/lib/sources";

export const runtime = "nodejs";

type Context = { params: Promise<{ key: string }> };

export const POST = route<Context>(async (request, context) => {
  const user = await requirePermission("sources.manage");
  const { key } = await context.params;
  const source = await sourceByKey(key);
  if (!source) throw new ApiError(404, "Data source not found.", "not_found");

  const result = await testSource(source);
  await updateSourceStatus(source.key, result.status);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "source.tested",
    entityType: "data_source",
    entityId: source.key,
    metadata: { ok: result.ok, status: result.status, latencyMs: result.latencyMs },
    ip: clientIp(request),
  });

  return json(result);
});
