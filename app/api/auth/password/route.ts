import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { changePasswordSchema } from "@/lib/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export const PATCH = route(async (request) => {
  const user = await requireUser();
  const body = await parseBody(request, changePasswordSchema);
  const ip = clientIp(request);

  const supabase = await createSupabaseServerClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: body.currentPassword,
  });
  if (signInError) {
    throw new ApiError(400, "Your current password is incorrect.", "invalid_password");
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: body.password });
  if (updateError) {
    throw new ApiError(400, updateError.message || "Your password could not be updated.", "password_update_failed");
  }

  await audit({
    actorId: user.id,
    actorEmail: user.email,
    action: "account.password_changed",
    entityType: "user",
    entityId: user.id,
    metadata: { otherSessionsRevoked: true },
    ip,
  });

  return json({ updated: true });
});
