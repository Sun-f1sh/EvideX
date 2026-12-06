import { audit } from "@/lib/audit";
import { clientIp, json, route } from "@/lib/api";
import { clearSessionCookie, getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const user = await getSessionUser();
  await clearSessionCookie();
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
