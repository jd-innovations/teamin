/**
 * Links inside chat text. Only http(s) addresses become links, so a message can't smuggle in
 * another scheme (javascript:, tel:, app schemes). TeamIn's own addresses open in the app.
 */

export interface TextPart {
  text: string;
  /** Set when this part is a link. */
  url?: string;
}

// Stops at whitespace and characters that can't appear unencoded in a URL.
const URL_PATTERN = /https?:\/\/[^\s<>"'`{}|\\^]+/gi;
// Punctuation that usually ends the sentence around a link rather than belonging to it.
const TRAILING = /[.,!?;:)\]]+$/;

export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const url = match[0].replace(TRAILING, '');
    if (!/^https?:\/\/[^/?#\s]+/i.test(url)) continue;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: url, url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

const OWN_HOSTS = new Set(['jointeamin.com', 'www.jointeamin.com', 'team-joined.vercel.app']);

/** The in-app path ("/groups/join?code=…") for a TeamIn web address, or null for other sites. */
export function inAppPath(url: string): string | null {
  const m = /^https:\/\/([^/?#:@]+)(\/[^#]*)?(#.*)?$/i.exec(url);
  if (!m || !OWN_HOSTS.has(m[1].toLowerCase())) return null;
  const path = m[2] ?? '/';
  // A protocol-relative "//host" path would leave the app; keep it a browser link instead.
  return path.startsWith('//') ? null : path;
}
