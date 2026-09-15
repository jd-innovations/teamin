import React, { createContext, useContext, useMemo } from 'react';

/**
 * Mock user session (Phase 1 → Phase 7). Replaced by Supabase Auth with
 * Sign in with Apple in Phase 8. Every feature reads the current user from
 * here so the swap is a single-file change.
 *
 * The id is a fixed UUID so Supabase RLS policies in Phases 2–6 can reference
 * it as a placeholder until real auth.uid() checks land.
 */

export type UserRole = 'member' | 'admin';

export interface SessionUser {
  id: string;
  displayName: string;
  email: string;
  /** App-level role. Admin unlocks the web dashboard routes in Phase 6.5. */
  role: UserRole;
  avatarUrl: string | null;
}

interface SessionContextValue {
  user: SessionUser;
  /** True once real auth exists and a user is signed in. Always true for the mock. */
  isSignedIn: boolean;
}

export const MOCK_USER: SessionUser = {
  id: '00000000-0000-4000-8000-000000000001',
  displayName: 'Jordan Dev',
  email: 'jordan@example.com',
  role: 'admin',
  avatarUrl: null,
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo<SessionContextValue>(() => ({ user: MOCK_USER, isSignedIn: true }), []);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within SessionProvider');
  return ctx;
}
