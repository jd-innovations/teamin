import { checkoutCodeError, checkoutCodeFor, commissionNoteError, shopLink, shopUrlError } from '@/lib/promoShop';

describe('partner shop rules', () => {
  it('accepts https affiliate links and an empty field', () => {
    expect(shopUrlError('')).toBeUndefined();
    expect(shopUrlError('https://www.awin1.com/cread.php?awinmid=1&awinaffid=2&clickref=TEAMIN20')).toBeUndefined();
    expect(shopUrlError('https://example.com')).toBeUndefined();
  });

  it('refuses anything but a plain https link', () => {
    for (const bad of ['http://example.com', 'javascript:alert(1)', 'https://localhost/x', 'https://exa mple.com', '//example.com', 'https://user@example.com/']) {
      expect(shopUrlError(bad)).toBeTruthy();
    }
    expect(shopUrlError(`https://example.com/${'a'.repeat(2000)}`)).toBeTruthy();
  });

  it('checks the checkout code and note', () => {
    expect(checkoutCodeError('TEAMIN-20OFF')).toBeUndefined();
    expect(checkoutCodeError('has space')).toBeTruthy();
    expect(commissionNoteError('x'.repeat(301))).toBeTruthy();
  });

  it('builds the counted link and picks the checkout code', () => {
    expect(shopLink('https://jointeamin.com/', 'abc')).toBe('https://jointeamin.com/go/abc');
    expect(checkoutCodeFor({ checkoutCode: null, code: 'TEAMIN20' })).toBe('TEAMIN20');
    expect(checkoutCodeFor({ checkoutCode: 'TEAMIN-20OFF', code: 'TEAMIN20' })).toBe('TEAMIN-20OFF');
  });
});
