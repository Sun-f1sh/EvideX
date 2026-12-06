import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const ip = clientIp(request);
  const body = await parseBody(request, loginSchema);

  const limit = rateLimit(`login:${ip}:${body.email}`, 10, 900_000);
  if (!limit.allowed) {
    throw new ApiError(429, `Too many sign-in attempts. Retry in ${limit.retryAfterSeconds}s.`, "rate_limited");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: body.email,
    password: body.password,
  });

  if (error) {
    await audit({
      action: "auth.login_failed",
      entityType: "user",
      entityId: null,
      metadata: { email: body.email, reason: "invalid_credentials" },
      ip,
    });
    throw new ApiError(401, "Email or password is incorrect.", "invalid_credentials");
  }

  const user = await getSessionUser();
  if (!user) {
    throw new ApiError(403, "Your account could not be loaded. Contact an administrator.", "account_unavailable");
  }
  if (user.status !== "active") {
    throw new ApiError(403, "This account is suspended. Contact an administrator.", "account_suspended");
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.login",
    entityType: "user",
    entityId: user.id,
    metadata: { role: user.roleKey },
    ip,
  });

  return json({ user });
});
