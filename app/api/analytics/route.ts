import { json, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { analyticsSnapshot } from "@/lib/analytics";
import { rangeFromParams } from "@/lib/range";

export const runtime = "nodejs";

export const GET = route(async (request) => {
  await requirePermission("analytics.read");
  const params = new URL(request.url).searchParams;
  const { from, to } = rangeFromParams(params);
  return json(await analyticsSnapshot(from, to));
});
