import { useEffect, useRef } from 'react';

import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useFontScale, useThemeContext, type FontScalePreference, type ThemePreference } from '@/theme';

/**
 * Phase 8: mirror theme and font-scale preferences to the user's
 * `user_settings` row. Local storage stays the fast path; on sign-in the
 * server row wins (so preferences follow the user across devices), and every
 * later change is upserted. No-op without Supabase or when signed out.
 */
export function useSettingsSync(): void {
  const { user, isSignedIn } = useSession();
  const theme = useThemeContext();
  const font = useFontScale();
  const hydratedFor = useRef<string | null>(null);

  // Pull on sign-in.
  useEffect(() => {
    if (!supabase || !isSignedIn || !user.id || hydratedFor.current === user.id) return;
    let cancelled = false;
    supabase
      .from('user_settings')
      .select('theme, font_scale')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        hydratedFor.current = user.id;
        const row = data as { theme: ThemePreference; font_scale: FontScalePreference } | null;
        if (row) {
          if (row.theme !== theme.preference) theme.setPreference(row.theme);
          if (row.font_scale !== font.preference) font.setPreference(row.font_scale);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn, user.id]);

  // Push on change (after hydration so the server row is not clobbered by local defaults).
  useEffect(() => {
    if (!supabase || !isSignedIn || hydratedFor.current !== user.id) return;
    void supabase
      .from('user_settings')
      .upsert({ user_id: user.id, theme: theme.preference, font_scale: font.preference, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  }, [isSignedIn, user.id, theme.preference, font.preference]);

  // Forget hydration on sign-out so the next user hydrates fresh.
  useEffect(() => {
    if (!isSignedIn) hydratedFor.current = null;
  }, [isSignedIn]);
}
