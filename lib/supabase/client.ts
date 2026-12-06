import { createBrowserClient } from "@supabase/ssr";
import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from "./env";

export function createSupabaseBrowserClient() {
  const url = supabaseUrl();
  const key = supabasePublishableKey();
  if (!url || !key || !isSupabaseConfigured()) return null;
  return createBrowserClient(url, key);
}
