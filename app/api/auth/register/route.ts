import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { createAuthToken, createSession, findUserByEmail, hashPassword, setSessionCookie, userById } from "@/lib/auth";
import { roleIdByKey, run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { deliverMail } from "@/lib/mail";
import { rateLimit } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const limit = rateLimit(`register:${ip}`, 5, 3_600_000);
  if (!limit.allowed) {
    throw new ApiError(429, "Too many registration attempts from this address. Try again later.", "rate_limited");
  }
  if ((process.env.REGISTRATION_ENABLED ?? "1") === "0") {
    throw new ApiError(403, "Self-service registration is closed. Ask an administrator for an account.", "registration_closed");
  }

  const body = await parseBody(request, registerSchema);
  if (findUserByEmail(body.email)) {
    throw new ApiError(409, "An account with this email already exists.", "email_taken");
  }

  const inserted = run(
    `INSERT INTO users (email, password_hash, name, role_id, status, organisation, email_verified_at)
     VALUES (?, ?, ?, ?, 'active', ?, NULL)`,
    body.email,
    hashPassword(body.password),
    body.name,
    roleIdByKey("standard_user"),
    body.organisation ?? null
  );

  const user = userById(inserted.lastInsertRowid);
  if (!user) throw new ApiError(500, "Account could not be created.", "create_failed");

  const session = createSession(user.id, { ip, userAgent: request.headers.get("user-agent") });
  await setSessionCookie(session.token);

  const token = createAuthToken(user.id, "email_verification", 24);
  const origin = process.env.APP_URL ?? new URL(request.url).origin;
  const actionUrl = `${origin}/verify-email?token=${encodeURIComponent(token)}`;
  const mail = deliverMail({
    to: user.email,
    subject: "Verify your EvideX email address",
    text: "Confirm your email address to finish setting up your EvideX account.",
    actionUrl,
  });

  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.registered",
    entityType: "user",
    entityId: user.id,
    metadata: { role: user.roleKey, organisation: body.organisation ?? null },
    ip,
  });

  return json({ user, verification: { previewUrl: mail.previewUrl, note: mail.note } }, 201);
});
