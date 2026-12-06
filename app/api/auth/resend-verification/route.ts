import { audit } from "@/lib/audit";
import { clientIp, json, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const user = await requireUser();
  const ip = clientIp(request);
  const limit = rateLimit(`resend:${user.id}`, 3, 900_000);
  if (!limit.allowed) throw new ApiError(429, "Please wait before requesting another email.", "rate_limited");
  if (user.emailVerified) throw new ApiError(400, "This email address is already verified.", "already_verified");

  const supabase = await createSupabaseServerClient();
  const origin = new URL(request.url).origin;
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: user.email,
    options: { emailRedirectTo: `${origin}/verify-email` },
  });

  if (error) {
    throw new ApiError(502, error.message || "Verification email could not be sent.", "mail_delivery_failed");
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.verification_resent",
    entityType: "user",
    entityId: user.id,
    metadata: { delivered: true },
    ip,
  });

  return json({ sent: true, note: "A verification email has been sent." });
});
