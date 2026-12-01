// Builds the Supabase Auth email templates in this folder from the shared email layout.
// Run from the repo root: npx deno run --allow-read --allow-write supabase/templates/build.ts supabase/templates
import { renderEmail } from '../functions/notify/email.ts';

const out = Deno.args[0];
const MARK = 'CODE_BLOCK_MARKER';
const codeBlock =
  '<p style="margin:6px 0 18px"><span style="display:inline-block;padding:14px 22px;border-radius:12px;background:#F4F4F5;' +
  "font-family:'SF Mono',Menlo,Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:#111111\">{{ .Token }}</span></p>";

const templates: Record<string, { heading: string; before: string; after: string }> = {
  'magic-link': {
    heading: 'Your TeamIn sign-in code',
    before: 'Enter this code in TeamIn to sign in.',
    after: "It works once and expires soon. If you didn't ask for it, ignore this email: nobody can sign in without the code.",
  },
  confirmation: {
    heading: 'Confirm your email for TeamIn',
    before: 'Enter this code in TeamIn to finish creating your account.',
    after: "It works once and expires soon. If you didn't try to create a TeamIn account, ignore this email.",
  },
  reauthentication: {
    heading: 'Your TeamIn confirmation code',
    before: 'Enter this code in TeamIn to confirm it is you.',
    after: "If you didn't ask for it, ignore this email and consider changing your password.",
  },
};

for (const [name, t] of Object.entries(templates)) {
  const { html } = renderEmail({
    heading: t.heading,
    preheader: `${t.before} The code is inside.`,
    lines: [t.before, MARK, t.after],
    footer: 'Sent to {{ .Email }} because this address was entered in TeamIn. Questions? support@jointeamin.com',
    logoUrl: 'https://jointeamin.com/brand/teamin-email-badge.png',
  });
  const body = html.replace(new RegExp(`<p[^>]*>${MARK}</p>`), codeBlock);
  await Deno.writeTextFile(`${out}/${name}.html`, body + '\n');
}
console.log('ok');
