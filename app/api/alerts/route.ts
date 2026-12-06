import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { getSessionUser, requirePermission } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { createAlert, searchAlerts } from "@/lib/alerts";
import { alertSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Sign in to read alerts.", "unauthenticated");
  const params = new URL(request.url).searchParams;
  const includeAllStatuses = params.get("scope") === "admin" && can(user.roleKey, "alerts.write");
  const result = await searchAlerts({
    q: params.get("q") ?? undefined,
    type: params.get("type") ?? undefined,
    severity: params.get("severity") ?? undefined,
    status: params.get("status") ?? undefined,
    level: params.get("level") ?? undefined,
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
    page: Number(params.get("page") ?? 1),
    pageSize: Number(params.get("pageSize") ?? 20),
    includeAllStatuses,
  });
  return json(result);
});

export const POST = route(async (request) => {
  const user = await requirePermission("alerts.write");
  const body = await parseBody(request, alertSchema);
  // Manual records can never be represented as official-source.
  const id = await createAlert(body, user.id);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "alert.created",
    entityType: "regulatory_alert",
    entityId: id,
    metadata: { title: body.title, authority: body.authority, severity: body.severity, status: body.status, level: "admin_entered" },
    ip: clientIp(request),
  });
  return json({ id }, 201);
});
