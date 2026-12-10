/**
 * Partner shop rules for promo codes (docs/wallet-shop-design.md). Must match the promo_codes check constraints.
 */

/** https only, a real host, no spaces, at most 2000 characters. */
export function shopUrlError(raw: string): string | undefined {
  const v = raw.trim();
  if (!v) return undefined;
  if (v.length > 2000) return 'That link is too long.';
  if (!/^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]+)?([/?#][^\s]*)?$/.test(v)) return 'Paste the full https:// link from the partner’s program.';
  return undefined;
}

/** 2–40 letters, digits, dashes or underscores. */
export function checkoutCodeError(raw: string): string | undefined {
  const v = raw.trim();
  if (!v) return undefined;
  return /^[A-Za-z0-9_-]{2,40}$/.test(v) ? undefined : '2–40 letters, digits, dashes or underscores.';
}

export function commissionNoteError(raw: string): string | undefined {
  return raw.trim().length > 300 ? 'Keep it under 300 characters.' : undefined;
}

/** The link the Wallet's Shop button opens: counted by TeamIn, then sent on to the partner. */
export function shopLink(origin: string, shopId: string): string {
  return `${origin.replace(/\/$/, '')}/go/${shopId}`;
}

/** What to show as the code to type at checkout: the partner's own code, or the TeamIn code. */
export function checkoutCodeFor(entry: { checkoutCode: string | null; code: string }): string {
  return entry.checkoutCode || entry.code;
}

/** Shop links always go through the production site, which rewrites /go/ to the `go` function (vercel.json). */
export const SHOP_ORIGIN = 'https://jointeamin.com';
