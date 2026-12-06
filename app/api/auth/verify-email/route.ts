import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { verifyEmailSchema } from "@/lib/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export const POST = route(async (request) => {
  const body = await parseBody(request, verifyEmailSchema);
  const supabase = await createSupabaseServerClient();

  const types = ["signup", "email", "email_change"] as const;
  let verified = false;
  let lastError: string | null = null;
  for (const type of types) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: body.token, type });
    if (!error) {
      verified = true;
      break;
    }
    lastError = error.message;
  }

  if (!verified) {
    throw new ApiError(400, "This verification link is invalid or has expired.", "invalid_token", lastError ? [{ path: "token", message: lastError }] : undefined);
  }

  const session = await getSessionUser().catch(() => null);
  await audit({
    actorId: session?.id ?? null,
    actorEmail: session?.email ?? null,
    action: "auth.email_verified",
    entityType: "user",
    entityId: session?.id ?? null,
    metadata: {},
    ip: clientIp(request),
  });

  return json({ verified: true });
});
