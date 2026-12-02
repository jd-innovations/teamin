// The one TeamIn email layout (docs/notifications-design.md). No dependencies, so the app's Jest tests can import it.
//
// Table-based, inline styles only, a white card on a light gray page with the logo badge at its top as a hosted PNG (SVG doesn't render in
// many mail apps), a hidden preview line for the inbox, and a plain-text part that says the same thing.

export interface EmailButton {
  label: string;
  url: string;
}

export interface EmailContent {
  /** Large first line. */
  heading: string;
  /** Inbox preview text (hidden in the message). Defaults to the first line. */
  preheader?: string;
  /** Paragraphs. Plain text: escaped, line breaks kept. */
  lines: string[];
  button?: EmailButton | null;
  /** Small print under the card. Plain text; URLs in it are not linked. */
  footer: string;
  /** A link shown in the small print (unsubscribe). */
  footerLink?: EmailButton | null;
  /** Absolute URL of the logo PNG. */
  logoUrl: string;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Only http(s) links go into an href; anything else is left out. */
export const safeUrl = (url: string | null | undefined): string | null => (url && /^https?:\/\//i.test(url) ? url : null);

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const INK = '#111111';
const MUTED = '#6B6B6B';
const PAGE = '#F4F4F5';

export function renderEmail(c: EmailContent): { html: string; text: string } {
  const button = c.button && safeUrl(c.button.url) ? c.button : null;
  const footerLink = c.footerLink && safeUrl(c.footerLink.url) ? c.footerLink : null;
  const preheader = c.preheader ?? c.lines[0] ?? c.heading;
  const paragraphs = c.lines
    .map((l) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:${INK};white-space:pre-wrap">${escapeHtml(l)}</p>`)
    .join('');
  const buttonHtml = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px"><tr><td style="border-radius:10px;background:${INK}">` +
      `<a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px">${escapeHtml(button.label)}</a>` +
      `</td></tr></table>`
    : '';
  const footerHtml =
    `<p style="margin:0;font-size:12px;line-height:1.5;color:${MUTED};white-space:pre-wrap">${escapeHtml(c.footer)}</p>` +
    (footerLink
      ? `<p style="margin:6px 0 0;font-size:12px;line-height:1.5"><a href="${escapeHtml(footerLink.url)}" style="color:${MUTED}">${escapeHtml(footerLink.label)}</a></p>`
      : '');

  const html =
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>${escapeHtml(c.heading)}</title></head>` +
    `<body style="margin:0;padding:0;background:${PAGE}">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAGE}">${escapeHtml(preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAGE}"><tr><td align="center" style="padding:28px 12px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">` +
    `<tr><td style="background:#FFFFFF;border-radius:14px;padding:26px 26px 28px;font-family:${FONT}">` +
    // The logo is a dark badge with its own background (white letters, orange "!"), so it reads the same when a mail
    // app's dark mode darkens the card. Gmail and others never recolor images.
    `<img src="${escapeHtml(c.logoUrl)}" width="168" height="40" alt="TeamIn" style="display:block;border:0;width:168px;height:40px;margin:0 0 22px">` +
    `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;color:${INK}">${escapeHtml(c.heading)}</h1>` +
    paragraphs +
    buttonHtml +
    `</td></tr>` +
    `<tr><td style="padding:18px 4px 0;font-family:${FONT}">${footerHtml}</td></tr>` +
    `</table></td></tr></table></body></html>`;

  const text = [
    c.heading,
    '',
    ...c.lines.flatMap((l) => [l, '']),
    ...(button ? [`${button.label}: ${button.url}`, ''] : []),
    '--',
    c.footer,
    ...(footerLink ? [`${footerLink.label}: ${footerLink.url}`] : []),
  ].join('\n');

  return { html, text };
}

/** Small print by kind of email. */
export const FOOTERS = {
  member: "You're getting this email because TeamIn couldn't reach you with a push notification. Choose what TeamIn sends you in the app under Me > Notifications.",
  account: 'This is a notice about your TeamIn account.',
  staff: 'Sent to the TeamIn moderation inbox.',
  service: 'This is a service announcement about your TeamIn account.',
  groupEmail:
    "You're getting this because an organizer of a TeamIn group you're in emailed everyone in it. Replies to this address aren't read: answer in the TeamIn app. To stop these emails, turn off Email updates or Team updates under Me > Notifications.",
} as const;
