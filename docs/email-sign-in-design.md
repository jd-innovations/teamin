# Email code sign-in: design and security decisions

Adds a one-time code by email next to Sign in with Apple, so people without an Apple device (Android,
Windows, web) can use Team Joined. Decided 2026-11-23.

## Primitive

- Supabase Auth email OTP: `signInWithOtp({ email, shouldCreateUser: true })`, then
  `verifyOtp({ email, token, type: 'email' })`. Supabase generates, stores and expires the code and
  issues the normal session (same JWT and refresh flow as Apple). No passwords to store or reset.
- Rejected: email + password (password storage, resets, credential stuffing); magic links only (links
  opened on another device or in an email app's browser don't sign in the app on this device).

## Abuse and enumeration

- `shouldCreateUser: true` means the response is the same whether or not the address has an account,
  so the form doesn't reveal who is registered.
- Rate limits are Supabase's: emails per hour per project and per address, and a cap on verify
  attempts. The app adds a 60-second resend cooldown. Codes expire after the Auth "OTP expiry" setting
  (set it to 10 minutes in the dashboard).
- Banned accounts can still sign in, as with Apple, but every write is blocked by
  `app.assert_not_banned()` / the RPC checks.

## Identity and privacy

- New accounts start as "New member" (no longer the part of the email before @, which leaked part of
  the address to group members). After sign-in, anyone still named "New member" is sent once to Edit
  profile to choose a name.
- The email address is never shown to other members (profiles holds no email).

## Delivery (to do in the dashboard)

- Supabase's built-in email only reaches the project team's own addresses, so production needs custom
  SMTP: Authentication → Emails → SMTP settings, using Resend (`smtp.resend.com`, port 465, user
  `resend`, password = a Resend API key, sender on the verified domain).
- Authentication → Emails → "Magic link" template must include `{{ .Token }}` so the email shows the
  6-digit code.

## Threat check (short)

- Spoofing: possession of the inbox is the factor, the same as any email login.
- Information disclosure: no account enumeration; no email shown to others.
- Denial of service: Supabase send and verify limits plus the client cooldown.
- Elevation: new accounts are members; roles and admin come only from existing server-side rules.
