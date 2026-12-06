import { json, route } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { ROLE_PERMISSIONS, type Permission } from "@/lib/permissions";

export const runtime = "nodejs";

export const GET = route(async () => {
  const user = await getSessionUser();
  if (!user) return json({ user: null, permissions: [] });
  const permissions = (ROLE_PERMISSIONS[user.roleKey as keyof typeof ROLE_PERMISSIONS] ?? []) as Permission[];
  return json({ user, permissions });
});
