import { audit } from "@/lib/audit";
import { clientIp, json, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { one, run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { canReadVerification, verificationDetail } from "@/lib/verification/service";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export const GET = route<Context>(async (_request, context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const detail = await verificationDetail(Number(id));
  if (!detail) throw new ApiError(404, "Verification not found.", "not_found");
  if (!canReadVerification(user, detail.userId)) {
    throw new ApiError(403, "You do not have access to this verification.", "forbidden");
  }
  return json({ verification: detail });
});

export const DELETE = route<Context>(async (request, context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const row = await one<{ id: number; user_id: number | null; public_id: string }>(
    "SELECT id, user_id, public_id FROM verification_requests WHERE id = ?",
    Number(id)
  );
  if (!row) throw new ApiError(404, "Verification not found.", "not_found");
  const isOwner = row.user_id === user.id;
  if (!isOwner && user.roleKey !== "super_admin") {
    throw new ApiError(403, "You can only delete your own verification records.", "forbidden");
  }
  await run("DELETE FROM verification_requests WHERE id = ?", row.id);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "history.deleted",
    entityType: "verification_request",
    entityId: row.public_id,
    metadata: { ownerId: row.user_id, deletedByAdmin: !isOwner },
    ip: clientIp(request),
  });
  return json({ deleted: true });
});
