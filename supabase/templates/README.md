# Supabase Auth email templates

Branded versions of the emails Supabase Auth sends, in the same layout as every other TeamIn email
(`supabase/functions/notify/email.ts`). They aren't deployed from here: paste each one into the dashboard.

Supabase dashboard → Authentication → Emails → Templates:

| Template in the dashboard | File | Subject |
|---|---|---|
| Magic Link (sign-in code for existing accounts) | `magic-link.html` | `Your TeamIn sign-in code: {{ .Token }}` |
| Confirm signup (code for new accounts) | `confirmation.html` | `Confirm your email for TeamIn` |
| Reauthentication | `reauthentication.html` | `Your TeamIn confirmation code` |

Paste the whole file into "Message body" (Source view) and set the subject. All three show `{{ .Token }}`, the six-digit
code the app asks for; none use the link (`{{ .ConfirmationURL }}`), because TeamIn signs in with codes.

The logo loads from `https://jointeamin.com/brand/teamin-email-badge.png`, so the website must be deployed first.

To change the wording, edit `build.ts` and run it from the repo root, then paste again:

```
npx deno run --allow-read --allow-write supabase/templates/build.ts supabase/templates
```
