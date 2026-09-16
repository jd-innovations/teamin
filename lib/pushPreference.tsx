import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { storage } from '@/lib/storage';

/**
 * Global push on/off preference. Local storage is the fast path (read at
 * launch before any network call); useSettingsSync mirrors it to the user's
 * `user_settings` row the same way it already does theme and font scale.
 */

const STORAGE_KEY = 'tj.pushEnabled';

interface PushPreferenceContextValue {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  isReady: boolean;
}

const PushPreferenceContext = createContext<PushPreferenceContextValue | null>(null);

export function PushPreferenceProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabledState] = useState(true);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    storage.getItem(STORAGE_KEY).then((stored) => {
      if (cancelled) return;
      if (stored === 'false') setEnabledState(false);
      setIsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    void storage.setItem(STORAGE_KEY, String(next));
  }, []);

  const value = useMemo<PushPreferenceContextValue>(() => ({ enabled, setEnabled, isReady }), [enabled, setEnabled, isReady]);

  return <PushPreferenceContext.Provider value={value}>{children}</PushPreferenceContext.Provider>;
}

export function usePushPreference(): PushPreferenceContextValue {
  const ctx = useContext(PushPreferenceContext);
  if (!ctx) throw new Error('usePushPreference must be used within PushPreferenceProvider');
  return ctx;
}
