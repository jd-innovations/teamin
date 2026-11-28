import { supabase } from '@/lib/supabase';

/**
 * Two-step sign-in (TOTP) for the admin dashboard (docs/admin-foundation-design.md). Supabase Auth MFA:
 * a verified factor plus a fresh code gives the session `aal2`, which the database requires for admin
 * and moderator actions once `admin_mfa_required` is on.
 */
export type MfaState = { kind: 'ok' } | { kind: 'verify'; factorId: string } | { kind: 'enroll' };

function client() {
  if (!supabase) throw new Error('Two-step sign-in needs Supabase configured.');
  return supabase;
}

/** Where this session stands: already verified, needs a code, or needs to set up an authenticator. */
export async function mfaState(): Promise<MfaState> {
  const c = client();
  const { data: aal, error } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  if (aal?.currentLevel === 'aal2') return { kind: 'ok' };
  return verifiedFactorId().then((factorId) => (factorId ? { kind: 'verify', factorId } : { kind: 'enroll' }));
}

export async function verifiedFactorId(): Promise<string | null> {
  const { data, error } = await client().auth.mfa.listFactors();
  if (error) throw error;
  return data?.totp?.find((f) => f.status === 'verified')?.id ?? null;
}

export interface Enrollment {
  factorId: string;
  /** otpauth:// link shown as a QR code. */
  uri: string;
  /** The same secret as text, for typing into an authenticator by hand. */
  secret: string;
}

/** Starts setup. Abandoned, never-verified attempts are removed first so the name stays free. */
export async function startEnrollment(): Promise<Enrollment> {
  const c = client();
  const { data: factors } = await c.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.status === 'unverified') await c.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'TeamIn dashboard' });
  if (error) throw error;
  return { factorId: data.id, uri: data.totp.uri, secret: data.totp.secret };
}

/** Checks a 6-digit code; on success the session becomes aal2. Also used to unlock after idle. */
export async function verifyCode(factorId: string, code: string): Promise<void> {
  const { error } = await client().auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s+/g, '') });
  if (error) throw error;
}

export function mfaErrorText(e: unknown): string {
  const msg = (e as { message?: string } | null)?.message ?? '';
  if (/invalid|expired|code/i.test(msg)) return "That code didn't work. Check the time on your phone and try the newest code.";
  if (/rate|too many/i.test(msg)) return 'Too many attempts. Wait a minute and try again.';
  return "Couldn't check the code. Try again.";
}
