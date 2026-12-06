import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { consumeAuthToken, getSessionUser } from "@/lib/auth";
import { run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { verifyEmailSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const body = await parseBody(request, verifyEmailSchema);
  const userId = await consumeAuthToken(body.token, "email_verification");
  if (!userId) {
    throw new ApiError(400, "This verification link is invalid or has expired.", "invalid_token");
  }
  await run("UPDATE users SET email_verified_at = COALESCE(email_verified_at, datetime('now')), updated_at = datetime('now') WHERE id = ?", userId);

  const session = await getSessionUser();
  await audit({
    actorId: session?.id ?? userId,
    actorEmail: session?.email ?? null,
    action: "auth.email_verified",
    entityType: "user",
    entityId: userId,
    metadata: {},
    ip: clientIp(request),
  });

  return json({ verified: true });
});
