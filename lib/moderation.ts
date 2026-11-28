/**
 * User copy for the moderation errors the database raises (docs/moderation-design.md):
 * P0020 objectionable_content from the text filter, P0021 terms_not_accepted from the terms check.
 * The filter never says which word matched, and neither does this copy.
 */
export const OBJECTIONABLE_TEXT = "That includes language that isn't allowed on TeamIn. Edit it and try again.";
export const OBJECTIONABLE_CHAT_TEXT = "Not sent: language that isn't allowed";
export const TERMS_REQUIRED_TEXT = 'Accept the Terms and Community Guidelines to post. Close and reopen TeamIn to see them.';

function codeAndMessage(e: unknown): { code: string; message: string } {
  const err = e as { code?: unknown; message?: unknown } | null;
  return { code: typeof err?.code === 'string' ? err.code : '', message: typeof err?.message === 'string' ? err.message : '' };
}

export function isObjectionableError(e: unknown): boolean {
  const { code, message } = codeAndMessage(e);
  return code === 'P0020' || message.includes('objectionable_content');
}

export function isTermsRequiredError(e: unknown): boolean {
  const { code, message } = codeAndMessage(e);
  return code === 'P0021' || message.includes('terms_not_accepted');
}

export const SUSPENDED_TEXT = 'Your account is suspended, so you can’t post right now. See Me for details and to appeal.';
export const BANNED_TEXT = 'Your account was banned, so you can’t post. See Me for details and to appeal.';

/** The moderation message for this error, or null when it's some other failure. */
export function moderationErrorText(e: unknown): string | null {
  if (isObjectionableError(e)) return OBJECTIONABLE_TEXT;
  if (isTermsRequiredError(e)) return TERMS_REQUIRED_TEXT;
  const { message } = codeAndMessage(e);
  if (message.includes('account_suspended')) return SUSPENDED_TEXT;
  if (message.includes('account_banned')) return BANNED_TEXT;
  return null;
}
