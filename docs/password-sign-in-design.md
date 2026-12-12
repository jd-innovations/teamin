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

## Screen layout (2026-11-30)

- `app/sign-in.tsx`: Sign in, with "Don't have an account? Sign up" at the bottom. Apple, Google, then email + Continue,
  which emails a code. Sign in mode offers "Use my password instead" (with Forgot password) on the code step. Sign up
  mode verifies the code on the throwaway client, offers an optional "Add a password?" (Skip), then hands the session
  to the app (`finishSignUp` → `setSession`). Either mode creates the account if needed; only the wording differs.

## Sign in with Google (2026-11-30)

- Supabase's Google provider with the authorization-code + PKCE flow (`flowType: 'pkce'`; the code verifier stays in
  this device's storage, so an intercepted redirect is useless elsewhere). Scopes: openid, email, profile only.
- iOS opens Google in the system sign-in sheet (`expo-web-browser` `openAuthSessionAsync`, ASWebAuthenticationSession),
  never Safari or an embedded web view (Google blocks those; Apple rejects Safari hand-offs). The redirect is
  `teamjoined://auth-callback`, which must be in Auth → URL Configuration → Redirect URLs; Supabase refuses any other.
  The native module ships in build 1.0.4; `googleSignInAvailable` hides the button on older builds. Web redirects to
  the site origin and supabase-js exchanges the code (`detectSessionInUrl`).
- Account linking: Supabase links a Google sign-in to an existing account with the same verified email (Google
  verifies addresses). A password set before confirmation can't survive that, because of the backstop trigger.
- New accounts take the Google name (`full_name`) through `app.handle_new_auth_user`, like Apple.
- App Store 4.8: offering Google requires offering Sign in with Apple, which comes first on the screen.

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

## Sign-in redesign (2026-12-12)

Why: a password user always got a code emailed first, and "Forgot password" a few seconds later asked for a second
code, which Auth refuses within 60 seconds ("too many requests"). An account with only Apple/Google got a bare
"wrong password" with no way forward.

- **Sign in:** email → Continue opens "Enter your password" for every address (nothing sent, nothing looked up), with
  "Email me a sign-in code" and "Forgot password?" on the same screen.
- **Codes only on request.** A code sent to the same address in the last 60 seconds is reused (client-side
  `lastCode`), so moving between code sign-in and reset never hits the rate limit.
- **Wrong password:** `WRONG_PASSWORD_TEXT` plus "use Apple, Google or a code, or set a password"; the link becomes
  "Set a password". The text is the same whether or not the account exists or has a password.
- **Forgot / set a password** (standard flow, 2026-12-12): "Reset your password" (email + **Send code**; nothing sent
  before the tap) → "Enter the code" (`verifyResetCode` checks it on the setup client) → "Choose a new password" (new +
  confirm, shown as typed so a browser-suggested password is visible) → `setPasswordWithCode(..., signIn = true)`, which
  reuses the verified session. A used code clears the reuse cache. Staff accounts (two-step sign-in) get the
  authenticator field on the last screen (Auth needs AAL2 to change a password).
- **Sign up:** email → code → "Almost done": name (required) and an optional password → `finishSignUp(password, name)`,
  which saves the name through the verified setup session first (profile rules apply: reserved and filtered words),
  then the password. Someone who signs up with an email that already has an account proves the inbox with the code
  and can rename that account, same as editing the profile.
- **Last used:** `lastSignInMethod` in device storage (apple / google / password / code, nothing else) puts a
  "Last used" tag on the Apple or Google button.
