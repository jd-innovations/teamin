import { codeErrorText, newPasswordErrorText, passwordProblem, signInErrorText, WRONG_PASSWORD_TEXT } from '@/lib/passwordRules';

describe('passwordProblem', () => {
  it('accepts a password with letters and a number', () => {
    expect(passwordProblem('court4life', 'sam@x.com')).toBeNull();
  });

  it('refuses short, letter-only, number-only and over-long passwords', () => {
    expect(passwordProblem('ab1')).toMatch(/at least 8/);
    expect(passwordProblem('abcdefghij')).toMatch(/letter and one number/);
    expect(passwordProblem('1234567890')).toMatch(/letter and one number/);
    expect(passwordProblem(`a1${'x'.repeat(80)}`)).toMatch(/72/);
  });

  it('refuses the email address or its name part', () => {
    expect(passwordProblem('Sam12345@x.com', 'sam12345@x.com')).toMatch(/email/);
    expect(passwordProblem('sam12345', 'sam12345@x.com')).toMatch(/email/);
  });
});

describe('auth error text', () => {
  it('never says whether an account exists', () => {
    expect(signInErrorText({ code: 'invalid_credentials' })).toBe(WRONG_PASSWORD_TEXT);
    expect(signInErrorText({ code: 'email_not_confirmed' })).toBe(WRONG_PASSWORD_TEXT);
  });

  it('explains breached and weak passwords', () => {
    expect(newPasswordErrorText({ code: 'weak_password', reasons: ['pwned'] })).toMatch(/data breach/);
    expect(newPasswordErrorText({ code: 'weak_password', reasons: ['length'] })).toMatch(/too weak/);
  });

  it('maps rate limits and bad codes', () => {
    expect(signInErrorText({ status: 429 })).toMatch(/Wait a minute/);
    expect(codeErrorText({ code: 'otp_expired' })).toMatch(/expired/);
  });
});
