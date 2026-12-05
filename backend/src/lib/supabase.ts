import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const backendDbKey = process.env.AXI_BACKEND_DB_KEY;

  if (!supabaseUrl || !supabaseKey || !backendDbKey) {
    throw new Error('Missing SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, or AXI_BACKEND_DB_KEY');
  }

  cachedClient = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        'x-axi-backend-key': backendDbKey,
      },
    },
  });

  return cachedClient;
}
