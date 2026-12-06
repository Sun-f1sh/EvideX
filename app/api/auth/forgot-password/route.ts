import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { createAuthToken, findUserByEmail } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { appBaseUrl, assertMailConfigured, clientMailFields, deliverMail, isMailDeliveryError } from "@/lib/mail";
import { passwordResetEmail } from "@/lib/mail-templates";
import { rateLimit } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";

const RESET_MINUTES = 60;

const GENERIC_NOTE = "If an account exists for that address, a single-use reset link has been issued and expires in one hour.";

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const limit = rateLimit(`forgot:${ip}`, 6, 3_600_000);
  if (!limit.allowed) {
    throw new ApiError(429, "Too many reset requests. Try again later.", "rate_limited");
  }
  // Applies to every request regardless of whether the address exists, so a
  // broken mail configuration cannot be used to enumerate accounts.
  assertMailConfigured();

  const body = await parseBody(request, forgotPasswordSchema);
  const record = await findUserByEmail(body.email);
  if (record) {
    const token = await createAuthToken(record.id, "password_reset", 1);
    const actionUrl = `${appBaseUrl(request.url)}/reset-password?token=${encodeURIComponent(token)}`;
    const template = passwordResetEmail({ name: record.name, actionUrl, expiresInMinutes: RESET_MINUTES });

    let previewUrl: string | undefined;
    try {
      const mail = await deliverMail({
        to: record.email,
        subject: template.subject,
        text: template.text,
        html: template.html,
        actionUrl,
        template: "password_reset",
      });
      // Development console mode only; clientMailFields strips this in production.
      previewUrl = clientMailFields(mail).previewUrl;
      await audit({
        actorId: record.id,
        actorEmail: record.email,
        action: "auth.password_reset_requested",
        entityType: "user",
        entityId: record.id,
        metadata: { delivered: mail.delivered },
        ip,
      });
    } catch (error) {
      if (!isMailDeliveryError(error)) throw error;
      // The response must stay identical whether or not the address exists.
      // The failure is logged by the mail module without the token.
      await audit({
        actorId: record.id,
        actorEmail: record.email,
        action: "auth.password_reset_delivery_failed",
        entityType: "user",
        entityId: record.id,
        metadata: { reason: error.reason },
        ip,
      });
    }

    // "accepted" describes the request, not delivery: SMTP outcomes are never
    // reported here because that would reveal whether the account exists.
    return json({ accepted: true, note: GENERIC_NOTE, previewUrl });
  }

  return json({ accepted: true, note: GENERIC_NOTE });
});
