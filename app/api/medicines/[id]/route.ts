import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { getSessionUser, requirePermission } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { archiveMedicine, medicineAlerts, medicineBatches, medicineDetail, medicineHistory, updateMedicine } from "@/lib/medicines";
import { medicineUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export const GET = route<Context>(async (_request, context) => {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Sign in to view reference records.", "unauthenticated");
  const { id } = await context.params;
  const medicine = await medicineDetail(Number(id));
  if (!medicine) throw new ApiError(404, "Reference record not found.", "not_found");
  return json({
    medicine,
    batches: await medicineBatches(medicine.id),
    alerts: await medicineAlerts(medicine.id, medicine.name),
    history: await medicineHistory(medicine.id),
  });
});

export const PATCH = route<Context>(async (request, context) => {
  const user = await requirePermission("medicines.write");
  const { id } = await context.params;
  const medicine = await medicineDetail(Number(id));
  if (!medicine) throw new ApiError(404, "Reference record not found.", "not_found");
  const body = await parseBody(request, medicineUpdateSchema);
  await updateMedicine(medicine.id, body, user.id);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "medicine.updated",
    entityType: "medicine",
    entityId: medicine.id,
    metadata: { fields: Object.keys(body) },
    ip: clientIp(request),
  });
  return json({ updated: true, medicine: await medicineDetail(medicine.id) });
});

export const DELETE = route<Context>(async (request, context) => {
  const user = await requirePermission("medicines.archive");
  const { id } = await context.params;
  const medicine = await medicineDetail(Number(id));
  if (!medicine) throw new ApiError(404, "Reference record not found.", "not_found");
  if (medicine.status === "archived") throw new ApiError(400, "This record is already archived.", "already_archived");
  await archiveMedicine(medicine.id);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "medicine.archived",
    entityType: "medicine",
    entityId: medicine.id,
    metadata: { name: medicine.name, previousStatus: medicine.status },
    ip: clientIp(request),
  });
  return json({ archived: true });
});
