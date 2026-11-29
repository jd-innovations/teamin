# Email + password accounts: design and security decisions

Adds email + password next to Sign in with Apple and emailed codes. Decided 2026-11-28, built 2026-11-29. Reasons: App
Review needs a demo login it can type (reviewers can't receive our emailed code), and some people simply prefer a
password.

## Primitive

- Supabase Auth email + password (bcrypt hashing, sessions, refresh rotation are Supabase's, the same JWT session
  as Apple and codes). Nothing homegrown: no hashing, no tokens, no reset links of our own.
- **A password is only ever set after the person proves they own the inbox.** Creating an account, forgetting a
  password and adding a password to an existing code/Apple account are one flow:
  1. enter email + new password, tap "Email me a code" → `signInWithOtp({ shouldCreateUser: true })` (the same code
     email as code sign-in; the Magic link template already shows `{{ .Token }}`),
  2. enter the code → a throwaway, in-memory auth client (`createSetupAuthClient()`, nothing persisted) runs
     `verifyOtp(type 'email')` then `updateUser({ password })`,
  3. the throwaway session signs out (`scope: 'local'`), the app signs in with the new password.
  If the password is refused at step 2 (too weak, found in a breach), the code isn't wasted: the person picks
  another password and the throwaway session tries again.
- Rejected: `supabase.auth.signUp({ email, password })`. It stores the password before the email is confirmed, so
  someone could register a victim's address with a password they know; if the victim later confirms (for example
  by signing in with a code), the attacker's password would still open the account ("pre-account takeover"). As a
  backstop for direct API calls, migration `20261001000001` clears any password on an account when its email is
  first confirmed through an emailed token (`confirmation_sent_at` set). Accounts an admin creates in the dashboard
  (auto-confirmed, no email sent) keep their password, which is how the App Review demo account is made.
- Rejected: reset links. Links open in the mail app's browser or on another device and need deep-link plumbing on
  two platforms; a 6-digit code works the same everywhere.

## Password rules

- Client (`lib/passwordRules.ts`): 8–72 characters (72 is bcrypt's limit), at least one letter and one number, not
  the email address. iOS offers a generated strong password (`textContentType="newPassword"`).
- Server (Auth → Providers → Email, set by hand): minimum length 8, required characters "Letters and digits",
  **leaked password protection on** (HaveIBeenPwned k-anonymity check, Pro plan). Server refusals come back as
  `weak_password` with reasons and are mapped to plain text.

## Enumeration and errors

- Requesting a code says the same thing for every address (existing behavior of `shouldCreateUser: true`).
- Wrong email and wrong password give one message ("Email or password is wrong."). An unconfirmed account gets the
  same message (our flow never leaves a password on an unconfirmed account).
- Rate limits: Supabase's per-IP limits on sign-in and verify attempts and its per-hour email limit; 60-second resend
  cooldown in the app. Rate-limit replies map to "Too many tries. Wait a minute and try again."

## Sessions

- Setting or changing a password signs out the account's other devices (`signOut({ scope: 'others' })`): the
  forgot-password path is also the "someone may know my password" path.
- Me → Password (`app/settings/password.tsx`) uses the same code flow for the signed-in account's own email, so a
  stolen session alone can't set a password; the code is checked by Supabase whatever the "Secure password change"
  setting is. Turn that setting on anyway (it guards the raw API).
- Ban, suspension and terms checks are unchanged: they live in the database, not in the sign-in method.

## App Review demo account

- Created by the admin in Supabase (Authentication → Users → Add user → Create new user, auto-confirm), a normal
  member, never staff. Seeded into a demo group with events, chat and a listing so every feature has content. Its
  password goes only into App Store Connect's review notes, never into the repo.

## Threat check (STRIDE)

- Spoofing: inbox possession before any password is set; breach-list check stops stuffed passwords; Supabase rate limits.
- Tampering: the throwaway client never touches the app's stored session; password changes go through Supabase only.
- Repudiation: Supabase Auth audit log records sign-ins, password changes and logouts.
- Information disclosure: no enumeration through code requests or sign-in errors; passwords never logged or stored by us.
- Denial of service: Supabase per-IP and email limits; the code request can't be used to lock anyone out.
- Elevation: new accounts are members; roles stay server-side; the demo account is a member.
