import { audit } from "@/lib/audit";
import { clientIp, json, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { listVerificationHistory } from "@/lib/verification/service";
import { run } from "@/lib/db";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  const user = await requireUser();
  const params = new URL(request.url).searchParams;
  const canReadAll = can(user.roleKey, "verification.read_all");
  const page = Math.max(1, Number(params.get("page") ?? 1));
  const result = await listVerificationHistory({
    search: params.get("q") ?? undefined,
    classification: params.get("classification") ?? undefined,
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
    medicine: params.get("medicine") ?? undefined,
    userId: canReadAll ? (params.get("userId") ? Number(params.get("userId")) : undefined) : user.id,
    limit: 20,
    offset: (page - 1) * 20,
  });
  return json({
    ...result,
    rows: result.rows.map((row) => ({
      ...row,
      input: JSON.parse(row.input_json) as Record<string, string | null>,
    })),
  });
});

export const DELETE = route(async (request) => {
  const user = await requireUser();
  const deleted = await run("DELETE FROM verification_requests WHERE user_id = ?", user.id);
  await run("DELETE FROM ocr_scans WHERE user_id = ?", user.id);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "history.cleared",
    entityType: "verification_request",
    entityId: user.id,
    metadata: { deletedVerifications: deleted.changes },
    ip: clientIp(request),
  });
  return json({ deleted: deleted.changes });
});
