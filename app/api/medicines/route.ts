import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { getSessionUser, requirePermission } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { createMedicine, searchMedicines } from "@/lib/medicines";
import { medicineSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Sign in to search the reference database.", "unauthenticated");

  const params = new URL(request.url).searchParams;
  const includeArchived = params.get("includeArchived") === "1" && can(user.roleKey, "medicines.write");
  const result = await searchMedicines({
    q: params.get("q") ?? undefined,
    recordType: params.get("recordType") ?? undefined,
    status: params.get("status") ?? undefined,
    source: params.get("source") ?? undefined,
    sort: params.get("sort") ?? undefined,
    dir: params.get("dir") ?? undefined,
    page: Number(params.get("page") ?? 1),
    pageSize: Number(params.get("pageSize") ?? 20),
    includeArchived,
  });
  return json(result);
});

export const POST = route(async (request) => {
  const user = await requirePermission("medicines.write");
  const body = await parseBody(request, medicineSchema);
  const id = await createMedicine(body, user.id);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "medicine.created",
    entityType: "medicine",
    entityId: id,
    metadata: { name: body.name, recordType: body.recordType, batches: body.batches?.length ?? 0 },
    ip: clientIp(request),
  });
  return json({ id }, 201);
});
