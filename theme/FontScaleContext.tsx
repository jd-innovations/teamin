import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { storage } from '@/lib/storage';

import { fontScale } from './tokens';

export type FontScalePreference = keyof typeof fontScale; // 'default' | 'large' | 'extraLarge'

const STORAGE_KEY = 'tj.fontScalePreference';
const PREFERENCES = Object.keys(fontScale) as FontScalePreference[];

interface FontScaleContextValue {
  /** Multiplier applied on top of OS Dynamic Type. 1 for "default". */
  scale: number;
  preference: FontScalePreference;
  setPreference: (preference: FontScalePreference) => void;
  /** False until the stored preference has been read. */
  isReady: boolean;
}

const FontScaleContext = createContext<FontScaleContextValue | null>(null);

function isPreference(value: unknown): value is FontScalePreference {
  return typeof value === 'string' && (PREFERENCES as string[]).includes(value);
}

export function FontScaleProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<FontScalePreference>('default');
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    storage.getItem(STORAGE_KEY).then((stored) => {
      if (cancelled) return;
      if (isPreference(stored)) setPreferenceState(stored);
      setIsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setPreference = useCallback((next: FontScalePreference) => {
    setPreferenceState(next);
    void storage.setItem(STORAGE_KEY, next);
  }, []);

  const value = useMemo<FontScaleContextValue>(
    () => ({ scale: fontScale[preference], preference, setPreference, isReady }),
    [preference, setPreference, isReady],
  );

  return <FontScaleContext.Provider value={value}>{children}</FontScaleContext.Provider>;
}

export function useFontScale(): FontScaleContextValue {
  const ctx = useContext(FontScaleContext);
  if (!ctx) throw new Error('useFontScale must be used within FontScaleProvider');
  return ctx;
}
