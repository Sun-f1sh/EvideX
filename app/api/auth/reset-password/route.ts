import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { consumeAuthToken, hashPassword } from "@/lib/auth";
import { run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const limit = rateLimit(`reset:${ip}`, 10, 900_000);
  if (!limit.allowed) throw new ApiError(429, "Too many attempts. Try again later.", "rate_limited");

  const body = await parseBody(request, resetPasswordSchema);
  const userId = await consumeAuthToken(body.token, "password_reset");
  if (!userId) {
    throw new ApiError(400, "This reset link is invalid or has expired. Request a new one.", "invalid_token");
  }

  await run(
    "UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?",
    hashPassword(body.password),
    userId
  );
  await run("DELETE FROM sessions WHERE user_id = ?", userId);
  await run("UPDATE auth_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL", userId);

  await audit({
    actorId: userId,
    action: "auth.password_reset_completed",
    entityType: "user",
    entityId: userId,
    metadata: { sessionsRevoked: true },
    ip,
  });

  return json({ reset: true });
});
