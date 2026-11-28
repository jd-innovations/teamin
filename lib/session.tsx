import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { TERMS_VERSION } from '@/lib/terms';

/**
 * Session (Phase 8). Backed by Supabase Auth with Sign in with Apple:
 * native `expo-apple-authentication` + signInWithIdToken on iOS, Apple's
 * web flow via signInWithOAuth on web. When Supabase is not configured the
 * provider falls back to the fixed mock user so a fresh clone still runs.
 *
 * The signed-in user's profile row (display name, role, ban state) is loaded
 * with the session and re-read when auth state changes.
 */

export type UserRole = 'member' | 'moderator' | 'admin';

/** Admins and moderators can open the dashboard (web only). */
export const isStaffRole = (role: UserRole) => role === 'admin' || role === 'moderator';

export interface SessionUser {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  avatarUrl: string | null;
}

export type SignInResult = { ok: true } | { ok: false; message: string };

interface SessionContextValue {
  user: SessionUser;
  isSignedIn: boolean;
  /** False until the persisted session has been checked. */
  isReady: boolean;
  signInWithApple: () => Promise<SignInResult>;
  /** Development-only email/password sign-in; hidden in production builds. */
  signInWithPassword: (email: string, password: string) => Promise<SignInResult>;
  /** Email code sign-in: send a 6-digit code, then verify it. */
  sendEmailCode: (email: string) => Promise<SignInResult>;
  verifyEmailCode: (email: string, code: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  /** Permanently deletes the account (App Store requirement). Signs out afterwards. */
  deleteAccount: () => Promise<SignInResult>;
  refreshProfile: () => Promise<void>;
  /** True once the signed-in user has accepted the current Terms and Community Guidelines. */
  termsAccepted: boolean;
  /** Records acceptance of the current terms (accept_terms RPC, server time). */
  acceptTerms: () => Promise<SignInResult>;
}

/** Used when Supabase is not configured (mock data mode). */
export const MOCK_USER: SessionUser = {
  id: '00000000-0000-4000-8000-000000000001',
  displayName: 'Jordan Dev',
  email: 'jordan@example.com',
  role: 'admin',
  avatarUrl: null,
};

const ANONYMOUS: SessionUser = { id: '', displayName: '', email: '', role: 'member', avatarUrl: null };

const SessionContext = createContext<SessionContextValue | null>(null);

interface ProfileRow {
  id: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  banned_at: string | null;
}

/** Display name of a new account until its owner picks one (see app.handle_new_auth_user). */
export const NEW_MEMBER_NAME = 'New member';

async function loadProfile(session: Session): Promise<SessionUser> {
  const email = session.user.email ?? '';
  if (!supabase) return { ...MOCK_USER, email };
  const { data } = await supabase.rpc('current_profile');
  const row = (data as ProfileRow[] | null)?.[0];
  if (!row) {
    // Trigger has not run yet (or user pre-dates it): create the row client-side.
    // Never the email prefix: other members would see part of the address.
    const fallbackName = (session.user.user_metadata?.full_name as string | undefined)?.trim() || NEW_MEMBER_NAME;
    await supabase.from('profiles').insert({ id: session.user.id, display_name: fallbackName });
    return { id: session.user.id, displayName: fallbackName, email, role: 'member', avatarUrl: null };
  }
  return { id: row.id, displayName: row.display_name, email, role: row.role, avatarUrl: row.avatar_url };
}

/** The terms version this user accepted, or 0. Own row only (RLS). */
async function loadTermsVersion(userId: string): Promise<number> {
  if (!supabase) return TERMS_VERSION;
  const { data } = await supabase.from('user_terms').select('version').eq('user_id', userId).maybeSingle();
  return (data as { version: number } | null)?.version ?? 0;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<SessionUser>(supabase ? ANONYMOUS : MOCK_USER);
  const [termsVersion, setTermsVersion] = useState(supabase ? 0 : TERMS_VERSION);
  const [isReady, setIsReady] = useState(!supabase);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    const apply = async (next: Session | null) => {
      if (cancelled) return;
      setSession(next);
      if (next) {
        try {
          const [profile, terms] = await Promise.all([loadProfile(next), loadTermsVersion(next.user.id).catch(() => 0)]);
          if (cancelled) return;
          setTermsVersion(terms);
          setUser(profile);
        } catch {
          setUser({ id: next.user.id, displayName: next.user.email ?? 'Member', email: next.user.email ?? '', role: 'member', avatarUrl: null });
        }
      } else {
        setTermsVersion(0);
        setUser(ANONYMOUS);
      }
      setIsReady(true);
    };

    void supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => void apply(next));
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signInWithApple = useCallback(async (): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    try {
      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'apple',
          options: { redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined },
        });
        return error ? { ok: false, message: error.message } : { ok: true };
      }
      const Apple = await import('expo-apple-authentication');
      const Crypto = await import('expo-crypto');
      // Apple's nonce pattern (same as Supabase's native Apple guide): Apple gets
      // the SHA-256 hash and embeds it in the identity token; Supabase gets the
      // raw value, hashes it, and compares. Binds the token to this request.
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
      const credential = await Apple.signInAsync({
        requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
        nonce: hashedNonce,
      });
      if (!credential.identityToken) return { ok: false, message: 'Apple did not return an identity token.' };
      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
        nonce: rawNonce,
      });
      if (error) return { ok: false, message: error.message };
      // Apple only sends the name on the first authorization; persist it if we got one.
      if (fullName && data.user) {
        // Only replaces a placeholder (new accounts, or older ones named after their email prefix).
        await supabase
          .from('profiles')
          .update({ display_name: fullName })
          .eq('id', data.user.id)
          .in('display_name', [NEW_MEMBER_NAME, data.user.email?.split('@')[0] ?? NEW_MEMBER_NAME]);
      }
      return { ok: true };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'ERR_REQUEST_CANCELED') return { ok: false, message: '' };
      // Apple's own "Sign Up Not Completed": failed between the device and Apple, before Supabase.
      if (code === 'ERR_REQUEST_UNKNOWN' || code === 'ERR_REQUEST_FAILED') {
        return { ok: false, message: "Apple couldn't complete sign-in. Please try again in a few minutes." };
      }
      return { ok: false, message: e instanceof Error ? e.message : 'Sign in failed.' };
    }
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? { ok: false, message: error.message } : { ok: true };
  }, []);

  /**
   * Email code sign-in, step 1: sends a 6-digit code. Creates the account on first use, and answers
   * the same either way, so the form never reveals who has an account (docs/email-sign-in-design.md).
   */
  const sendEmailCode = useCallback(async (email: string): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
    if (!error) return { ok: true };
    const status = (error as { status?: number }).status;
    if (status === 429 || /rate limit|security purposes/i.test(error.message)) {
      return { ok: false, message: 'Too many codes requested. Wait a minute and try again.' };
    }
    return { ok: false, message: "Couldn't send the code. Check the address and try again." };
  }, []);

  /** Email code sign-in, step 2: exchanges the code for a session. */
  const verifyEmailCode = useCallback(async (email: string, code: string): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    if (!error) return { ok: true };
    if (/expired|invalid/i.test(error.message)) return { ok: false, message: 'That code is wrong or has expired. Request a new one.' };
    return { ok: false, message: "Couldn't sign you in. Try again." };
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  }, []);

  const deleteAccount = useCallback(async (): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    // The delete-account edge function removes the account's files and data, then the sign-in
    // (docs/account-deletion-design.md).
    const { error } = await supabase.functions.invoke('delete-account', { body: {} });
    if (error) return { ok: false, message: "Couldn't delete your account. Check your connection and try again." };
    await supabase.auth.signOut();
    return { ok: true };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session) setUser(await loadProfile(session));
  }, [session]);

  const acceptTerms = useCallback(async (): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    const { error } = await supabase.rpc('accept_terms', { p_version: TERMS_VERSION });
    if (error) return { ok: false, message: "Couldn't save that. Check your connection and try again." };
    setTermsVersion(TERMS_VERSION);
    return { ok: true };
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      isSignedIn: supabase ? session !== null && user.id !== '' : true,
      isReady,
      signInWithApple,
      signInWithPassword,
      sendEmailCode,
      verifyEmailCode,
      signOut,
      deleteAccount,
      refreshProfile,
      termsAccepted: termsVersion >= TERMS_VERSION,
      acceptTerms,
    }),
    [user, session, isReady, signInWithApple, signInWithPassword, sendEmailCode, verifyEmailCode, signOut, deleteAccount, refreshProfile, termsVersion, acceptTerms],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within SessionProvider');
  return ctx;
}
