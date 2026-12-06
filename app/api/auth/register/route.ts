import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requireUser, userById } from "@/lib/auth";
import { one, roleIdByKey, run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.signUp({
    email: body.email,
    password: body.password,
    options: {
      data: { name: body.name, organisation: body.organisation ?? null },
      emailRedirectTo: `${new URL(request.url).origin}/verify-email`,
    },
  });

  if (error) {
    const message = /already/i.test(error.message)
      ? "An account with this email already exists."
      : error.message || "Registration could not be completed.";
    throw new ApiError(/already/i.test(error.message) ? 409 : 400, message, "registration_failed");
  }

  const authUser = data.user;
  if (!authUser) throw new ApiError(500, "Account could not be created.", "create_failed");

  let user = await (async () => {
    const row = await one<{ id: number }>("SELECT id FROM users WHERE supabase_user_id = ?", authUser.id);
    if (row) return userById(row.id);
    return null;
  })();

  if (!user) {
    const inserted = await run(
      `INSERT INTO users (email, password_hash, name, role_id, status, organisation, email_verified_at, supabase_user_id)
       VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`,
      body.email,
      "",
      body.name,
      await roleIdByKey("standard_user"),
      body.organisation ?? null,
      authUser.email_confirmed_at ?? null,
      authUser.id
    );
    user = await userById(inserted.lastInsertRowid);
  }

  if (!user) throw new ApiError(500, "Account could not be created.", "create_failed");

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "auth.registered",
    entityType: "user",
    entityId: user.id,
    metadata: { role: user.roleKey, organisation: body.organisation ?? null, emailConfirmed: Boolean(authUser.email_confirmed_at) },
    ip,
  });

  return json(
    {
      user,
      verification: {
        sent: !data.session,
        note: data.session
          ? "Your account is active."
          : "Check your email to confirm your address. Verification does not block use of the workspace.",
      },
    },
    201
  );
});
