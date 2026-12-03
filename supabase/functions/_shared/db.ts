import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

let client: SupabaseClient | null = null;

/** Service-role client. Never exposed to the app. */
export function serviceClient(): SupabaseClient {
  if (client) return client;
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY')!;
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}
