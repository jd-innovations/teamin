import type { Session } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { NATIVE_AUTH_REDIRECT, googleSignInAvailable } from '@/lib/googleSignIn';
import { codeErrorText, newPasswordErrorText, signInErrorText } from '@/lib/passwordRules';
import { profileErrorText } from '@/lib/profile';
import { unregisterPushOnSignOut } from '@/lib/push';
import { createSetupAuthClient, supabase } from '@/lib/supabase';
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

/** needsMfa: the account has two-step sign-in; call again with the authenticator code. */
export type SignInResult = { ok: true } | { ok: false; message: string; needsMfa?: boolean };
/** stage 'mfa': the account has two-step sign-in; ask for the authenticator code and call again with it (no new email). */
export type SetPasswordResult = { ok: true } | { ok: false; stage: 'code' | 'password' | 'mfa'; message: string };

/** Auth refuses a password change on an account with two-step sign-in until the session is AAL2. */
function needsMfa(error: unknown): boolean {
  const e = (error ?? {}) as { code?: string; message?: string };
  return e.code === 'insufficient_aal' || /aal2/i.test(e.message ?? '');
}

interface SessionContextValue {
  user: SessionUser;
  isSignedIn: boolean;
  /** False until the persisted session has been checked. */
  isReady: boolean;
  signInWithApple: () => Promise<SignInResult>;
  /** Google through the system sign-in sheet (iOS) or a redirect (web). Empty message = cancelled. */
  signInWithGoogle: () => Promise<SignInResult>;
  /**
   * Sign up, step 2: checks the code without signing in yet, so the optional "Add a password?" step can run first.
   * Then finishSignUp(password or null) saves the password (if any) and signs in.
   */
  verifySignUpCode: (email: string, code: string) => Promise<SignInResult>;
  finishSignUp: (password: string | null, displayName?: string, mfaCode?: string) => Promise<SignInResult>;
  /** Email + password sign-in (docs/password-sign-in-design.md). */
  signInWithPassword: (email: string, password: string) => Promise<SignInResult>;
  /**
   * Sets a password after checking the code from sendEmailCode: creates the account, resets a forgotten password, or
   * adds a password to a code/Apple account. Signs other devices out. With `signIn`, signs this device in afterwards.
   * `stage` says which step failed, so a refused password can be retried without a new code.
   */
  setPasswordWithCode: (email: string, code: string, password: string, signIn: boolean, mfaCode?: string) => Promise<SetPasswordResult>;
  /** Forgot password, step 2: checks the emailed code before a new password is chosen (setPasswordWithCode then reuses it). */
  verifyResetCode: (email: string, code: string) => Promise<SignInResult>;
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

  const signInWithGoogle = useCallback(async (): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    if (!googleSignInAvailable) return { ok: false, message: 'Update TeamIn to sign in with Google.' };
    const failed = { ok: false as const, message: "Google sign-in didn't finish. Try again." };
    try {
      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined, queryParams: { prompt: 'select_account' } },
        });
        return error ? failed : { ok: true };
      }
      // PKCE: supabase-js keeps the code verifier in this device's storage; only this app can exchange the code.
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: NATIVE_AUTH_REDIRECT, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
      });
      if (error || !data.url) return failed;
      const WebBrowser: typeof import('expo-web-browser') = require('expo-web-browser');
      const result = await WebBrowser.openAuthSessionAsync(data.url, NATIVE_AUTH_REDIRECT);
      if (result.type !== 'success') return { ok: false, message: '' };
      const Linking: typeof import('expo-linking') = require('expo-linking');
      const params = Linking.parse(result.url).queryParams ?? {};
      const code = typeof params.code === 'string' ? params.code : null;
      if (!code) return failed;
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      return exchangeError ? failed : { ok: true };
    } catch {
      return failed;
    }
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    return error ? { ok: false, message: signInErrorText(error) } : { ok: true };
  }, []);

  // The verified throwaway session, kept so a refused password can be retried without a new code.
  const setup = useRef<{ email: string; client: SupabaseClient } | null>(null);

  const verifySignUpCode = useCallback(async (email: string, code: string): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    const address = email.trim().toLowerCase();
    const client = createSetupAuthClient();
    if (!client) return { ok: true };
    const { error } = await client.auth.verifyOtp({ email: address, token: code.trim(), type: 'email' });
    if (error) return { ok: false, message: codeErrorText(error) };
    setup.current = { email: address, client };
    return { ok: true };
  }, []);

  const finishSignUp = useCallback(async (password: string | null, displayName?: string, mfaCode?: string): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    const current = setup.current;
    if (!current) return { ok: false, message: 'That took too long. Go back and request a new code.' };
    // The name first: if it's refused (reserved or filtered words), nothing else has changed yet and they can retry.
    const name = displayName?.trim();
    if (name) {
      const { data: who } = await current.client.auth.getUser();
      if (!who.user) {
        setup.current = null;
        return { ok: false, message: 'That took too long. Go back and request a new code.' };
      }
      const { error } = await current.client.from('profiles').update({ display_name: name }).eq('id', who.user.id);
      if (error) return { ok: false, message: profileErrorText(error) };
    }
    if (password) {
      if (mfaCode) {
        const { data: factors } = await current.client.auth.mfa.listFactors();
        const totp = factors?.totp?.[0];
        if (!totp) return { ok: false, needsMfa: true, message: 'Couldn’t find your authenticator. Go back and request a new code.' };
        const { error: mfaError } = await current.client.auth.mfa.challengeAndVerify({ factorId: totp.id, code: mfaCode.trim() });
        if (mfaError) return { ok: false, needsMfa: true, message: 'That authenticator code didn’t work. Enter the current one.' };
      }
      const { error } = await current.client.auth.updateUser({ password });
      if (error && needsMfa(error)) {
        return { ok: false, needsMfa: true, message: 'Your account uses two-step sign-in. Enter the 6-digit code from your authenticator app.' };
      }
      if (error) return { ok: false, message: newPasswordErrorText(error) };
      // An existing account that used Sign up: a new password signs its other devices out.
      await current.client.auth.signOut({ scope: 'others' }).catch(() => undefined);
    }
    const { data } = await current.client.auth.getSession();
    if (!data.session) {
      setup.current = null;
      return { ok: false, message: 'That took too long. Go back and request a new code.' };
    }
    // Hand the verified session to the app's client; the throwaway one is dropped without signing out.
    const { error } = await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
    if (error) return { ok: false, message: "Couldn't sign you in. Try again." };
    setup.current = null;
    return { ok: true };
  }, []);

  const verifyResetCode = useCallback(async (email: string, code: string): Promise<SignInResult> => {
    if (!supabase) return { ok: true };
    const address = email.trim().toLowerCase();
    const client = createSetupAuthClient();
    if (!client) return { ok: true };
    const { error } = await client.auth.verifyOtp({ email: address, token: code.trim(), type: 'email' });
    if (error) return { ok: false, message: codeErrorText(error) };
    setup.current = { email: address, client };
    return { ok: true };
  }, []);

  const setPasswordWithCode = useCallback(
    async (email: string, code: string, password: string, signIn: boolean, mfaCode?: string): Promise<SetPasswordResult> => {
      if (!supabase) return { ok: true };
      const address = email.trim().toLowerCase();
      let current = setup.current?.email === address ? setup.current : null;
      if (!current) {
        const client = createSetupAuthClient();
        if (!client) return { ok: true };
        const { error } = await client.auth.verifyOtp({ email: address, token: code.trim(), type: 'email' });
        if (error) return { ok: false, stage: 'code', message: codeErrorText(error) };
        current = { email: address, client };
        setup.current = current;
      }
      if (mfaCode) {
        // Step up the verified session with the authenticator app (the code above is already used; it isn't asked again).
        const { data: factors } = await current.client.auth.mfa.listFactors();
        const totp = factors?.totp?.[0];
        if (!totp) return { ok: false, stage: 'mfa', message: 'Couldn’t find your authenticator. Request a new code and try again.' };
        const { error: mfaError } = await current.client.auth.mfa.challengeAndVerify({ factorId: totp.id, code: mfaCode.trim() });
        if (mfaError) return { ok: false, stage: 'mfa', message: 'That authenticator code didn’t work. Enter the current one.' };
      }
      const { error: pwError } = await current.client.auth.updateUser({ password });
      if (pwError && needsMfa(pwError)) {
        return { ok: false, stage: 'mfa', message: 'Your account uses two-step sign-in. Enter the 6-digit code from your authenticator app.' };
      }
      if (pwError) {
        // An expired throwaway session needs a fresh code.
        if ((pwError as { status?: number }).status === 401) {
          setup.current = null;
          return { ok: false, stage: 'code', message: 'That took too long. Request a new code.' };
        }
        return { ok: false, stage: 'password', message: newPasswordErrorText(pwError) };
      }
      setup.current = null;
      // Every other device signs out, then the throwaway session ends. From Me (already signed in), "others" is
      // sent by this device's session so it stays signed in.
      if (signIn) await current.client.auth.signOut({ scope: 'others' }).catch(() => undefined);
      await current.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
      if (!signIn) await supabase.auth.signOut({ scope: 'others' }).catch(() => undefined);
      if (signIn) {
        const { error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error) return { ok: false, stage: 'password', message: 'Your password is saved. Sign in with it now.' };
      }
      return { ok: true };
    },
    [],
  );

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
    await unregisterPushOnSignOut();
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
      signInWithGoogle,
      verifySignUpCode,
      finishSignUp,
      signInWithPassword,
      setPasswordWithCode,
      verifyResetCode,
      sendEmailCode,
      verifyEmailCode,
      signOut,
      deleteAccount,
      refreshProfile,
      termsAccepted: termsVersion >= TERMS_VERSION,
      acceptTerms,
    }),
    [user, session, isReady, signInWithApple, signInWithGoogle, verifySignUpCode, finishSignUp, signInWithPassword, setPasswordWithCode, verifyResetCode, sendEmailCode, verifyEmailCode, signOut, deleteAccount, refreshProfile, termsVersion, acceptTerms],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within SessionProvider');
  return ctx;
}
