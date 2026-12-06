import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const limit = rateLimit(`reset:${ip}`, 10, 900_000);
  if (!limit.allowed) throw new ApiError(429, "Too many attempts. Try again later.", "rate_limited");

  const body = await parseBody(request, resetPasswordSchema);
  const supabase = await createSupabaseServerClient();

  const { error: verifyError } = await supabase.auth.verifyOtp({
    token_hash: body.token,
    type: "recovery",
  });

  if (verifyError) {
    const { error: codeError } = await supabase.auth.exchangeCodeForSession(body.token);
    if (codeError) {
      throw new ApiError(400, "This reset link is invalid or has expired. Request a new one.", "invalid_token");
    }
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: body.password });
  if (updateError) {
    throw new ApiError(400, updateError.message || "This reset link is invalid or has expired. Request a new one.", "invalid_token");
  }

  const user = await getSessionUser().catch(() => null);
  await audit({
    actorId: user?.id ?? null,
    actorEmail: user?.email ?? null,
    action: "auth.password_reset_completed",
    entityType: "user",
    entityId: user?.id ?? null,
    metadata: { sessionsRevoked: true },
    ip,
  });

  return json({ reset: true });
});
