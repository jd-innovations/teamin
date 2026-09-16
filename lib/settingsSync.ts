import { useEffect, useState } from 'react';

import { usePushPreference } from '@/lib/pushPreference';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useFontScale, useThemeContext, type FontScalePreference, type ThemePreference } from '@/theme';

/**
 * Phase 8: mirror theme, font-scale, and push-enabled preferences to the
 * user's `user_settings` row. Local storage stays the fast path; on sign-in
 * the server row wins (so preferences follow the user across devices), and
 * every later change is upserted. No-op without Supabase or when signed out.
 *
 * `hydratedFor` is React state, not a ref: the "push" effect below depends on
 * it, so the moment hydration finishes (asynchronously, after the pull's
 * effect body has already returned) that state update re-runs the push
 * effect. A ref would not do this — mutating a ref never triggers a
 * re-render, so a push effect gated on a ref value only re-checks it when
 * one of the *other* listed dependencies changes, meaning any preference
 * change that lands before hydration resolves is silently dropped instead
 * of retried once hydration catches up.
 */
export function useSettingsSync(): void {
  const { user, isSignedIn } = useSession();
  const theme = useThemeContext();
  const font = useFontScale();
  const push = usePushPreference();
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  // Pull on sign-in.
  useEffect(() => {
    if (!supabase || !isSignedIn || !user.id || hydratedFor === user.id) return;
    let cancelled = false;
    supabase
      .from('user_settings')
      .select('theme, font_scale, push_enabled')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const row = data as { theme: ThemePreference; font_scale: FontScalePreference; push_enabled: boolean } | null;
        if (row) {
          if (row.theme !== theme.preference) theme.setPreference(row.theme);
          if (row.font_scale !== font.preference) font.setPreference(row.font_scale);
          if (row.push_enabled !== push.enabled) push.setEnabled(row.push_enabled);
        }
        setHydratedFor(user.id);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSignedIn, user.id]);

  // Push on change (after hydration so the server row is not clobbered by local defaults),
  // and also right when hydration itself completes, to catch anything that changed
  // locally while the pull was still in flight.
  useEffect(() => {
    if (!supabase || !isSignedIn || hydratedFor !== user.id) return;
    void supabase.from('user_settings').upsert(
      { user_id: user.id, theme: theme.preference, font_scale: font.preference, push_enabled: push.enabled, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  }, [isSignedIn, user.id, theme.preference, font.preference, push.enabled, hydratedFor]);

  // Forget hydration on sign-out so the next user hydrates fresh.
  useEffect(() => {
    if (!isSignedIn) setHydratedFor(null);
  }, [isSignedIn]);
}
