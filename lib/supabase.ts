import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase client. Reads EXPO_PUBLIC_* vars, which Expo inlines at build time
 * for both iOS and web. When they are absent (fresh clone, no project yet)
 * `supabase` is null and data layers fall back to their in-memory mock stores.
 *
 * Until Phase 8 there is no auth session; requests go out with the
 * publishable key only and the database maps that to the mock user via
 * app.current_user_id(). See supabase/migrations.
 */

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          // No sign-in until Phase 8; avoid touching storage or URL hash.
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      })
    : null;

export const isSupabaseConfigured = supabase !== null;
