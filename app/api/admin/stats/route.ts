import { json, route } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { adminSnapshot } from "@/lib/analytics";

export const runtime = "nodejs";

export const GET = route(async () => {
  await requirePermission("users.read");
  return json(await adminSnapshot());
});
