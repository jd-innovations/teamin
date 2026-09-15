import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { storage } from '@/lib/storage';

import { darkTheme, lightTheme, type ColorScheme, type Theme } from './tokens';

export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'tj.themePreference';
const PREFERENCES: ThemePreference[] = ['system', 'light', 'dark'];

interface ThemeContextValue {
  /** Resolved theme object. Components read tokens from here. */
  theme: Theme;
  /** Which scheme is actually in effect after resolving "system". */
  scheme: ColorScheme;
  /** The user's stored choice. */
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  /** False until the stored preference has been read. */
  isReady: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isPreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (PREFERENCES as string[]).includes(value);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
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

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    void storage.setItem(STORAGE_KEY, next);
  }, []);

  const scheme: ColorScheme =
    preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference;

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: scheme === 'dark' ? darkTheme : lightTheme,
      scheme,
      preference,
      setPreference,
      isReady,
    }),
    [scheme, preference, setPreference, isReady],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Full context: theme plus preference controls. Used by Settings. */
export function useThemeContext(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useThemeContext must be used within ThemeProvider');
  return ctx;
}

/** The common case: just the resolved theme tokens. */
export function useTheme(): Theme {
  return useThemeContext().theme;
}
