import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { hashPassword, requireUser, sha256, verifyPassword } from "@/lib/auth";
import { cookies } from "next/headers";
import { one, run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { changePasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const PATCH = route(async (request) => {
  const user = await requireUser();
  const body = await parseBody(request, changePasswordSchema);

  const record = await one<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
  if (!record || !verifyPassword(body.currentPassword, record.password_hash)) {
    throw new ApiError(400, "Your current password is incorrect.", "invalid_password");
  }

  const store = await cookies();
  const token = store.get("evidex_session")?.value;

  await run(
    "UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?",
    hashPassword(body.password),
    user.id
  );
  if (token) await run("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", user.id, sha256(token));
  else await run("DELETE FROM sessions WHERE user_id = ?", user.id);

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "account.password_changed",
    entityType: "user",
    entityId: user.id,
    metadata: { otherSessionsRevoked: true },
    ip: clientIp(request),
  });

  return json({ updated: true });
});
