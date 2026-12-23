import { storage } from './storage';

/**
 * Group invite links (docs/invite-design.md). A link only carries the join code people already
 * share by hand; opening it fills in the join screen, and joining still takes a tap.
 */

/** Always the public domain, so the link is a Universal Link on iOS and works in any browser. */
export const INVITE_ORIGIN = 'https://jointeamin.com';

// Random codes are 6 characters; admins can pick 6 to 12 letters and digits (docs/join-requests-design.md).
const CODE = /^[A-Z0-9]{6,12}$/;

/** A join code from a link, QR scan or typing: normalized, or null if it can't be a code. */
export function parseInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // Only letters, digits, spaces and dashes; anything else isn't a code someone was given.
  if (/[^A-Za-z0-9\s-]/.test(raw)) return null;
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return CODE.test(code) ? code : null;
}

export function inviteUrl(code: string): string {
  return `${INVITE_ORIGIN}/groups/join?code=${encodeURIComponent(code)}`;
}

/** The link goes last, on its own line: Messages only shows its preview card at the start or end of a text. */
export function inviteMessage(groupName: string, code: string): string {
  return `You're invited to join ${groupName} on TeamIn, our app for schedules and team chat. Code: ${code}\n\nTap to join, no app needed:\n${inviteUrl(code)}`;
}

/** The invite code in a URL (any origin or the app scheme), if the URL is a join link. */
export function inviteCodeFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*\/?(?:--\/)?groups\/join\/?\?(.*)$/i.exec(url) ?? /^[a-z][a-z0-9+.-]*:\/\/groups\/join\/?\?(.*)$/i.exec(url);
  if (!match) return null;
  for (const pair of match[1].split('#')[0].split('&')) {
    const [key, value = ''] = pair.split('=');
    if (key === 'code') {
      try {
        return parseInviteCode(decodeURIComponent(value));
      } catch {
        return null;
      }
    }
  }
  return null;
}

// A link opened while signed out is kept until sign-in finishes (it survives the web OAuth reload).
const PENDING_KEY = 'pending_invite_code';
const listeners = new Set<(code: string | null) => void>();

export async function savePendingInvite(code: string): Promise<void> {
  await storage.setItem(PENDING_KEY, code);
  listeners.forEach((l) => l(code));
}

export async function takePendingInvite(): Promise<string | null> {
  const code = parseInviteCode(await storage.getItem(PENDING_KEY));
  await storage.removeItem(PENDING_KEY);
  listeners.forEach((l) => l(null));
  return code;
}

/** The kept code without using it up (the sign-in screen shows the team it belongs to). */
export async function peekPendingInvite(): Promise<string | null> {
  return parseInviteCode(await storage.getItem(PENDING_KEY));
}

/** Called with the kept code whenever it's saved or used. Returns the unsubscribe function. */
export function onPendingInvite(listener: (code: string | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
