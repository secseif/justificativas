import 'server-only';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cache: SupabaseClient | null = null;

/** Cliente com service role — usar SOMENTE no servidor. */
export function supabaseAdmin() {
  if (cache) return cache;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Variáveis do Supabase não configuradas.');
  cache = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cache;
}

export type Db = SupabaseClient;
