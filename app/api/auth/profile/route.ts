import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requireUser, userById } from "@/lib/auth";
import { run } from "@/lib/db";
import { profileSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const PATCH = route(async (request) => {
  const user = await requireUser();
  const body = await parseBody(request, profileSchema);
  await run("UPDATE users SET name = ?, organisation = ?, updated_at = datetime('now') WHERE id = ?", body.name, body.organisation ?? null, user.id);
  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "account.profile_updated",
    entityType: "user",
    entityId: user.id,
    metadata: { nameChanged: body.name !== user.name, organisationChanged: (body.organisation ?? null) !== user.organisation },
    ip: clientIp(request),
  });
  return json({ user: await userById(user.id) });
});
