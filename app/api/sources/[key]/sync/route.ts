import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { runSync, sourceByKey } from "@/lib/sources";
import { syncRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";

type Context = { params: Promise<{ key: string }> };

export const POST = route<Context>(async (request, context) => {
  const user = await requirePermission("sources.sync");
  const { key } = await context.params;
  const source = await sourceByKey(key);
  if (!source) throw new ApiError(404, "Data source not found.", "not_found");
  if (!source.syncable) {
    throw new ApiError(
      400,
      "This authority publishes no machine-readable interface, so EvideX does not run an automated synchronisation for it.",
      "source_not_syncable"
    );
  }
  if (!source.enabled) throw new ApiError(400, "Enable this source before synchronising.", "source_disabled");

  const limit = rateLimit(`source-sync:${source.key}:${user.id}`, 3, 120_000);
  if (!limit.allowed) throw new ApiError(429, "Synchronisations are rate limited. Try again in a couple of minutes.", "rate_limited");

  const body = await parseBody(request, syncRequestSchema);
  const outcome = await runSync({
    sourceKey: source.key,
    triggeredBy: "manual",
    actorId: user.id,
    actorEmail: user.email,
    mode: body.mode,
  });

  return json(outcome, outcome.status === "failed" ? 502 : 200);
});
