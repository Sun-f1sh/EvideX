import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ApiError } from "@/lib/errors";
import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from "./env";

export async function createSupabaseServerClient() {
  const url = supabaseUrl();
  const key = supabasePublishableKey();
  if (!url || !key || !isSupabaseConfigured()) {
    throw new ApiError(503, "Supabase authentication is not configured for this deployment.", "auth_not_configured");
  }

  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // `setAll` can be called from a Server Component where cookies are
          // read-only; the middleware is responsible for refreshing sessions.
        }
      },
    },
  });
}

export async function getSupabaseServerClientOrNull() {
  if (!isSupabaseConfigured()) return null;
  return createSupabaseServerClient();
}
