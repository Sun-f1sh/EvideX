import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { createAuthToken, createSession, findUserByEmail, hashPassword, setSessionCookie, userById } from "@/lib/auth";
import { roleIdByKey, run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import {
  appBaseUrl,
  assertMailConfigured,
  clientMailFields,
  deliverMail,
  isMailDeliveryError,
} from "@/lib/mail";
import { verificationEmail } from "@/lib/mail-templates";
import { rateLimit } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validation";

export const runtime = "nodejs";

const VERIFICATION_HOURS = 24;

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const limit = rateLimit(`register:${ip}`, 5, 3_600_000);
  if (!limit.allowed) {
    throw new ApiError(429, "Too many registration attempts from this address. Try again later.", "rate_limited");
  }
  if ((process.env.REGISTRATION_ENABLED ?? "1") === "0") {
    throw new ApiError(403, "Self-service registration is closed. Ask an administrator for an account.", "registration_closed");
  }
  // Fail before creating an account that could never receive a verification link.
  assertMailConfigured();

  const body = await parseBody(request, registerSchema);
  if (await findUserByEmail(body.email)) {
    throw new ApiError(409, "An account with this email already exists.", "email_taken");
  }

  const inserted = await run(
    `INSERT INTO users (email, password_hash, name, role_id, status, organisation, email_verified_at)
     VALUES (?, ?, ?, ?, 'active', ?, NULL)`,
    body.email,
    hashPassword(body.password),
    body.name,
    await roleIdByKey("standard_user"),
    body.organisation ?? null
  );

  const user = await userById(inserted.lastInsertRowid);
  if (!user) throw new ApiError(500, "Account could not be created.", "create_failed");

  const session = await createSession(user.id, { ip, userAgent: request.headers.get("user-agent") });
  await setSessionCookie(session.token);

  const token = await createAuthToken(user.id, "email_verification", VERIFICATION_HOURS);
  const actionUrl = `${appBaseUrl(request.url)}/verify-email?token=${encodeURIComponent(token)}`;
  const template = verificationEmail({ name: user.name, actionUrl, expiresInHours: VERIFICATION_HOURS });

  let verification: { sent: boolean; note: string; previewUrl?: string };
  try {
    const mail = await deliverMail({
      to: user.email,
      subject: template.subject,
      text: template.text,
      html: template.html,
      actionUrl,
      template: "email_verification",
    });
    verification = clientMailFields(mail);
  } catch (error) {
    if (!isMailDeliveryError(error)) throw error;
    // The account exists and the session is valid; only delivery failed.
    verification = {
      sent: false,
      note: "Your account was created, but the verification email could not be delivered. Use “Resend verification” once email delivery is restored.",
    };
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.registered",
    entityType: "user",
    entityId: user.id,
    metadata: { role: user.roleKey, organisation: body.organisation ?? null, verificationEmailSent: verification.sent },
    ip,
  });

  return json({ user, verification }, 201);
});
