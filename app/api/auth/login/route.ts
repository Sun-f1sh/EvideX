import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import {
  createSession,
  findUserByEmail,
  purgeExpiredSessions,
  setSessionCookie,
  userById,
  verifyPassword,
} from "@/lib/auth";
import { run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { rateLimit, resetRateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";

export const runtime = "nodejs";

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const body = await parseBody(request, loginSchema);

  const limit = rateLimit(`login:${ip}:${body.email}`, 10, 900_000);
  if (!limit.allowed) {
    throw new ApiError(429, `Too many sign-in attempts. Retry in ${limit.retryAfterSeconds}s.`, "rate_limited");
  }

  const record = await findUserByEmail(body.email);
  if (!record) {
    await audit({
      action: "auth.login_failed",
      entityType: "user",
      entityId: null,
      metadata: { email: body.email, reason: "unknown_account" },
      ip,
    });
    throw new ApiError(401, "Email or password is incorrect.", "invalid_credentials");
  }

  if (record.locked_until && new Date(`${record.locked_until.replace(" ", "T")}Z`).getTime() > Date.now()) {
    throw new ApiError(423, "This account is temporarily locked after repeated failed sign-ins. Try again later.", "locked");
  }

  if (!verifyPassword(body.password, record.password_hash)) {
    const failures = Number(record.failed_attempts ?? 0) + 1;
    if (failures >= MAX_FAILURES) {
      await run(
        "UPDATE users SET failed_attempts = ?, locked_until = datetime('now', ?), updated_at = datetime('now') WHERE id = ?",
        failures,
        `+${LOCK_MINUTES} minutes`,
        record.id
      );
    } else {
      await run("UPDATE users SET failed_attempts = ?, updated_at = datetime('now') WHERE id = ?", failures, record.id);
    }
    await audit({
      actorId: record.id,
      actorEmail: record.email,
      action: "auth.login_failed",
      entityType: "user",
      entityId: record.id,
      metadata: { reason: "bad_password", failures },
      ip,
    });
    throw new ApiError(401, "Email or password is incorrect.", "invalid_credentials");
  }

  if (record.status !== "active") {
    await audit({
      actorId: record.id,
      actorEmail: record.email,
      action: "auth.login_blocked",
      entityType: "user",
      entityId: record.id,
      metadata: { reason: "suspended" },
      ip,
    });
    throw new ApiError(403, "This account is suspended. Contact an administrator.", "account_suspended");
  }

  await run(
    "UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
    record.id
  );
  await purgeExpiredSessions();

  const session = await createSession(record.id, { ip, userAgent: request.headers.get("user-agent") });
  await setSessionCookie(session.token);
  resetRateLimit(`login:${ip}:${body.email}`);

  await audit({
    actorId: record.id,
    actorEmail: record.email,
    action: "auth.login",
    entityType: "user",
    entityId: record.id,
    metadata: { role: record.role_key },
    ip,
  });

  return json({ user: await userById(record.id) });
});
