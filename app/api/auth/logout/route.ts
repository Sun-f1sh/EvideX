import { audit } from "@/lib/audit";
import { clientIp, json, route } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const user = await getSessionUser();
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } catch {
    // Logout should still clear the local view even if Supabase is unavailable.
  }
  if (user) {
    await audit({
      actorId: user.id,
      actorEmail: user.email,
      action: "auth.logout",
      entityType: "user",
      entityId: user.id,
      metadata: {},
      ip: clientIp(request),
    });
  }
  return json({ signedOut: true });
});
