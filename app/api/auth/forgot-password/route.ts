import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { createAuthToken, findUserByEmail } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { deliverMail } from "@/lib/mail";
import { rateLimit } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const limit = rateLimit(`forgot:${ip}`, 6, 3_600_000);
  if (!limit.allowed) {
    throw new ApiError(429, "Too many reset requests. Try again later.", "rate_limited");
  }

  const body = await parseBody(request, forgotPasswordSchema);
  const record = findUserByEmail(body.email);
  const origin = process.env.APP_URL ?? new URL(request.url).origin;
  let previewUrl: string | undefined;
  let note = "If an account exists for that address, a reset link has been issued.";

  if (record) {
    const token = createAuthToken(record.id, "password_reset", 1);
    const actionUrl = `${origin}/reset-password?token=${encodeURIComponent(token)}`;
    const mail = deliverMail({
      to: record.email,
      subject: "Reset your EvideX password",
      text: "A password reset was requested for your EvideX account. The link expires in one hour.",
      actionUrl,
    });
    previewUrl = mail.previewUrl;
    note = mail.note;
    audit({
      actorId: record.id,
      actorEmail: record.email,
      action: "auth.password_reset_requested",
      entityType: "user",
      entityId: record.id,
      metadata: {},
      ip,
    });
  }

  // Identical response shape whether or not the address exists.
  return json({ sent: true, note, previewUrl });
});
