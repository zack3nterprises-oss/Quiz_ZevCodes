import { createClient } from "@supabase/supabase-js";
import { getServiceRoleSupabaseEnv } from "@/lib/env";

/**
 * Trusted server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Used exclusively inside server route handlers and server-side guest/scoring operations.
 */
export function createSupabaseAdminClient() {
  const { url, serviceRoleKey } = getServiceRoleSupabaseEnv();
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
