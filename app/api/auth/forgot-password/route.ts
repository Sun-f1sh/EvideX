import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const GENERIC_NOTE = "If an account exists for that address, a single-use reset link has been issued.";

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const limit = rateLimit(`forgot:${ip}`, 6, 3_600_000);
  if (!limit.allowed) {
    throw new ApiError(429, "Too many reset requests. Try again later.", "rate_limited");
  }

  const body = await parseBody(request, forgotPasswordSchema);
  const origin = new URL(request.url).origin;
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase.auth.resetPasswordForEmail(body.email, {
    redirectTo: `${origin}/reset-password`,
  });

  if (error) {
    // Keep the response generic so account existence is not disclosed.
    console.error("[evidex] password reset request failed", error.message);
  } else {
    const user = await getSessionUser().catch(() => null);
    await audit({
      actorId: user?.id ?? null,
      actorEmail: body.email,
      action: "auth.password_reset_requested",
      entityType: "user",
      entityId: user?.id ?? null,
      metadata: {},
      ip,
    });
  }

  return json({ accepted: true, note: GENERIC_NOTE });
});
