import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { getSessionUser, requirePermission } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { alertDetail, archiveAlert, setAlertStatus, updateAlert } from "@/lib/alerts";
import { can } from "@/lib/permissions";
import { alertUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export const GET = route<Context>(async (_request, context) => {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Sign in to read alerts.", "unauthenticated");
  const { id } = await context.params;
  const alert = await alertDetail(Number(id));
  if (!alert) throw new ApiError(404, "Alert not found.", "not_found");
  if (alert.status !== "active" && !can(user.roleKey, "alerts.write")) {
    throw new ApiError(404, "Alert not found.", "not_found");
  }
  return json({ alert });
});

export const PATCH = route<Context>(async (request, context) => {
  const user = await requirePermission("alerts.write");
  const { id } = await context.params;
  const alert = await alertDetail(Number(id));
  if (!alert) throw new ApiError(404, "Alert not found.", "not_found");
  if (alert.verification_level === "official_source") {
    throw new ApiError(
      403,
      "Official-source alerts are immutable here: they are replaced only by a later synchronisation from their issuing source.",
      "official_alert_immutable"
    );
  }

  const body = await parseBody(request, alertUpdateSchema);
  if (body.status && body.status !== alert.status) {
    // Publication and archival are a separate permission from drafting.
    await requirePermission("alerts.publish");
  }

  await updateAlert(alert.id, body);
  if (body.status && body.status !== alert.status) await setAlertStatus(alert.id, body.status);

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: body.status && body.status !== alert.status ? "alert.status_changed" : "alert.updated",
    entityType: "regulatory_alert",
    entityId: alert.id,
    metadata: { fields: Object.keys(body), previousStatus: alert.status, status: body.status ?? alert.status },
    ip: clientIp(request),
  });

  return json({ alert: await alertDetail(alert.id) });
});

export const DELETE = route<Context>(async (request, context) => {
  const user = await requirePermission("alerts.publish");
  const { id } = await context.params;
  const alert = await alertDetail(Number(id));
  if (!alert) throw new ApiError(404, "Alert not found.", "not_found");
  if (alert.verification_level === "official_source") {
    throw new ApiError(403, "Official-source alerts cannot be archived manually.", "official_alert_immutable");
  }
  await archiveAlert(alert.id);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "alert.archived",
    entityType: "regulatory_alert",
    entityId: alert.id,
    metadata: { title: alert.title },
    ip: clientIp(request),
  });
  return json({ archived: true });
});
