import { audit } from "@/lib/audit";
import { clientIp, json, route } from "@/lib/api";
import { createAuthToken, requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { appBaseUrl, assertMailConfigured, clientMailFields, deliverMail } from "@/lib/mail";
import { verificationEmail } from "@/lib/mail-templates";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const VERIFICATION_HOURS = 24;

export const POST = route(async (request) => {
  const user = await requireUser();
  const ip = clientIp(request);
  const limit = rateLimit(`resend:${user.id}`, 3, 900_000);
  if (!limit.allowed) throw new ApiError(429, "Please wait before requesting another email.", "rate_limited");
  if (user.emailVerified) throw new ApiError(400, "This email address is already verified.", "already_verified");
  assertMailConfigured();

  const token = await createAuthToken(user.id, "email_verification", VERIFICATION_HOURS);
  const actionUrl = `${appBaseUrl(request.url)}/verify-email?token=${encodeURIComponent(token)}`;
  const template = verificationEmail({ name: user.name, actionUrl, expiresInHours: VERIFICATION_HOURS });

  const mail = await deliverMail({
    to: user.email,
    subject: template.subject,
    text: template.text,
    html: template.html,
    actionUrl,
    template: "email_verification",
  });

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.verification_resent",
    entityType: "user",
    entityId: user.id,
    metadata: { delivered: mail.delivered },
    ip,
  });

  return json({ ...clientMailFields(mail) });
});
