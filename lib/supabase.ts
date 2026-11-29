import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { storage } from '@/lib/storage';

/**
 * Supabase client. Reads EXPO_PUBLIC_* vars, which Expo inlines at build time
 * for both iOS and web. When they are absent (fresh clone, no project yet)
 * `supabase` is null and data layers fall back to their in-memory mock stores.
 *
 * Sessions persist through the same key/value store used for preferences:
 * SecureStore on iOS, localStorage on web. Web also needs detectSessionInUrl
 * so the Sign in with Apple redirect completes.
 */

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: {
            getItem: (k) => storage.getItem(k),
            setItem: (k, v) => storage.setItem(k, v),
            removeItem: (k) => storage.removeItem(k),
          },
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: Platform.OS === 'web',
          flowType: 'pkce',
        },
      })
    : null;

export const isSupabaseConfigured = supabase !== null;

/**
 * A short-lived auth client that keeps its session in memory only. Used to check an emailed code and set a
 * password without touching the app's stored session (docs/password-sign-in-design.md).
 */
export function createSetupAuthClient(): SupabaseClient | null {
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'teamin-password-setup' },
  });
}
