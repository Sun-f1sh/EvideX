import { json, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { queryAudit } from "@/lib/audit";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  await requirePermission("audit.read");
  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Number(params.get("page") ?? 1));
  const pageSize = 30;
  const result = await queryAudit({
    search: params.get("q") ?? undefined,
    action: params.get("action") ?? undefined,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return json({ ...result, page, pageSize });
});
