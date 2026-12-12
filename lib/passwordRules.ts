/** Password rules and error text (docs/password-sign-in-design.md). Mirrors the Supabase Auth password settings. */

export const PASSWORD_MIN = 8;
/** bcrypt ignores everything past 72 bytes. */
export const PASSWORD_MAX = 72;

export const PASSWORD_HINT = `At least ${PASSWORD_MIN} characters, with a letter and a number.`;

/** What's wrong with a new password, or null when it meets the rules. */
export function passwordProblem(password: string, email = ''): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return `Use ${PASSWORD_MAX} characters or fewer.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Use at least one letter and one number.';
  const address = email.trim().toLowerCase();
  if (address && (password.toLowerCase() === address || password.toLowerCase() === address.split('@')[0])) {
    return "Don't use your email address as your password.";
  }
  return null;
}

interface AuthErrorLike {
  message?: string;
  code?: string;
  status?: number;
  reasons?: string[];
}

const isRateLimited = (e: AuthErrorLike) =>
  e.status === 429 || e.code === 'over_request_rate_limit' || e.code === 'over_email_send_rate_limit' || /rate limit|security purposes/i.test(e.message ?? '');

/** Sign-in failures. Never says whether the email has an account. */
/** Wrong email or password. Never says which, so the form doesn't reveal who has an account (or a password). */
export const WRONG_PASSWORD_TEXT = 'That email and password don’t match.';

export function signInErrorText(error: unknown): string {
  const e = (error ?? {}) as AuthErrorLike;
  if (isRateLimited(e)) return 'Too many tries. Wait a minute and try again.';
  if (e.code === 'invalid_credentials' || e.code === 'email_not_confirmed' || /invalid login|not confirmed/i.test(e.message ?? '')) {
    return WRONG_PASSWORD_TEXT;
  }
  return "Couldn't sign you in. Check your connection and try again.";
}

/** Failures while saving a new password. */
export function newPasswordErrorText(error: unknown): string {
  const e = (error ?? {}) as AuthErrorLike;
  if (isRateLimited(e)) return 'Too many tries. Wait a minute and try again.';
  const reasons = e.reasons ?? [];
  if (reasons.includes('pwned') || /pwned|breach|leaked/i.test(e.message ?? '')) {
    return 'That password has appeared in a data breach. Choose a different one.';
  }
  if (e.code === 'weak_password' || reasons.length > 0) return `That password is too weak. ${PASSWORD_HINT}`;
  if (e.code === 'same_password') return 'Choose a password you haven’t used for this account.';
  return "Couldn't save the password. Try again.";
}

/** Failures checking the emailed code. */
export function codeErrorText(error: unknown): string {
  const e = (error ?? {}) as AuthErrorLike;
  if (isRateLimited(e)) return 'Too many tries. Wait a minute and try again.';
  if (e.code === 'otp_expired' || /expired|invalid/i.test(e.message ?? '')) return 'That code is wrong or has expired. Request a new one.';
  return "Couldn't check the code. Try again.";
}
