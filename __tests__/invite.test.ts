import qrcode from 'qrcode-generator';

jest.mock('@/lib/storage', () => {
  const data = new Map<string, string>();
  return {
    storage: {
      getItem: async (k: string) => data.get(k) ?? null,
      setItem: async (k: string, v: string) => void data.set(k, v),
      removeItem: async (k: string) => void data.delete(k),
    },
  };
});

import { inviteCodeFromUrl, inviteMessage, inviteUrl, parseInviteCode, savePendingInvite, takePendingInvite } from '@/lib/invite';

describe('parseInviteCode', () => {
  it('normalizes case, spaces and dashes', () => {
    expect(parseInviteCode(' hawk-42 ')).toBe('HAWK42');
  });
  it('rejects anything that cannot be a join code', () => {
    expect(parseInviteCode('HAWK4')).toBeNull(); // too short
    expect(parseInviteCode('RIVERSIDEHAWK1')).toBeNull(); // too long (custom codes go up to 12)
    expect(parseInviteCode('HAWK!2')).toBeNull(); // only letters, digits, spaces and dashes
    expect(parseInviteCode(undefined)).toBeNull();
    expect(parseInviteCode(['HAWK42'])).toBeNull();
  });
});

describe('invite links', () => {
  it('builds a jointeamin.com link and message', () => {
    expect(inviteUrl('HAWK42')).toBe('https://jointeamin.com/groups/join?code=HAWK42');
    const message = inviteMessage('Riverside Hawks', 'HAWK42');
    expect(message).toContain('Riverside Hawks');
    expect(message).toContain('Code: HAWK42');
    // Last, so Messages shows the preview card.
    expect(message.endsWith('\nhttps://jointeamin.com/groups/join?code=HAWK42')).toBe(true);
  });

  it('reads the code back from web, universal and app-scheme links', () => {
    expect(inviteCodeFromUrl('https://jointeamin.com/groups/join?code=HAWK42')).toBe('HAWK42');
    expect(inviteCodeFromUrl('http://localhost:8081/groups/join?x=1&code=hawk42#top')).toBe('HAWK42');
    expect(inviteCodeFromUrl('teamjoined://groups/join?code=HAWK42')).toBe('HAWK42');
  });

  it('ignores other paths and bad codes', () => {
    expect(inviteCodeFromUrl('https://jointeamin.com/groups/abc?code=HAWK42')).toBeNull();
    expect(inviteCodeFromUrl('https://jointeamin.com/groups/join?code=%E0%A4%A')).toBeNull();
    expect(inviteCodeFromUrl('https://jointeamin.com/groups/join?code=<script>')).toBeNull();
    expect(inviteCodeFromUrl(null)).toBeNull();
  });

  it('keeps a pending invite once', async () => {
    await savePendingInvite('HAWK42');
    expect(await takePendingInvite()).toBe('HAWK42');
    expect(await takePendingInvite()).toBeNull();
  });
});

describe('qrcode-generator', () => {
  it('encodes an invite link into a square matrix', () => {
    const qr = qrcode(0, 'M');
    qr.addData(inviteUrl('HAWK42'));
    qr.make();
    const n = qr.getModuleCount();
    expect(n).toBeGreaterThanOrEqual(21);
    // Finder pattern: top-left corner module is dark, the one inside its ring is light.
    expect(qr.isDark(0, 0)).toBe(true);
    expect(qr.isDark(1, 1)).toBe(false);
  });
});
