import { audit } from "@/lib/audit";
import { clientIp, json, route } from "@/lib/api";
import { createAuthToken, requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { deliverMail } from "@/lib/mail";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const user = await requireUser();
  const ip = clientIp(request);
  const limit = rateLimit(`resend:${user.id}`, 3, 900_000);
  if (!limit.allowed) throw new ApiError(429, "Please wait before requesting another email.", "rate_limited");
  if (user.emailVerified) throw new ApiError(400, "This email address is already verified.", "already_verified");

  const token = createAuthToken(user.id, "email_verification", 24);
  const origin = process.env.APP_URL ?? new URL(request.url).origin;
  const actionUrl = `${origin}/verify-email?token=${encodeURIComponent(token)}`;
  const mail = deliverMail({
    to: user.email,
    subject: "Verify your EvideX email address",
    text: "Confirm your email address for EvideX.",
    actionUrl,
  });

  audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.verification_resent",
    entityType: "user",
    entityId: user.id,
    metadata: {},
    ip,
  });

  return json({ sent: true, previewUrl: mail.previewUrl, note: mail.note });
});
