import { MAX_RENEWALS, RENEW_WINDOW_DAYS, canRenew, daysLeft, formatPrice, listingErrorText } from '@/lib/listings';

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

describe('daysLeft', () => {
  it('rounds up partial days and never goes below zero', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(daysLeft({ expiresAt: '2026-01-03T12:00:00Z' }, now)).toBe(3);
    expect(daysLeft({ expiresAt: '2025-12-30T00:00:00Z' }, now)).toBe(0);
  });
});

describe('canRenew', () => {
  it('only offers renew in the last week of an active listing', () => {
    expect(canRenew({ status: 'active', expiresAt: inDays(RENEW_WINDOW_DAYS + 3), renewCount: 0 })).toBe(false);
    expect(canRenew({ status: 'active', expiresAt: inDays(RENEW_WINDOW_DAYS - 1), renewCount: 0 })).toBe(true);
    expect(canRenew({ status: 'pending', expiresAt: inDays(1), renewCount: 0 })).toBe(true);
  });

  it('lets expired and sold listings be relisted', () => {
    expect(canRenew({ status: 'expired', expiresAt: inDays(-3), renewCount: 0 })).toBe(true);
    expect(canRenew({ status: 'sold', expiresAt: inDays(20), renewCount: 0 })).toBe(true);
  });

  it('stops at the renewal limit and never renews removed listings', () => {
    expect(canRenew({ status: 'expired', expiresAt: inDays(-3), renewCount: MAX_RENEWALS })).toBe(false);
    expect(canRenew({ status: 'removed', expiresAt: inDays(1), renewCount: 0 })).toBe(false);
  });
});

describe('formatPrice', () => {
  it('shows Free for zero and drops cents on whole dollars', () => {
    expect(formatPrice(0)).toBe('Free');
    expect(formatPrice(2500)).toMatch(/^\$25$/);
    expect(formatPrice(1999)).toMatch(/^\$19\.99$/);
  });
});

describe('listingErrorText', () => {
  it('maps server errors to user copy', () => {
    expect(listingErrorText({ code: 'P0010' })).toMatch(String(MAX_RENEWALS));
    expect(listingErrorText({ message: 'too_early_to_renew' })).toMatch(String(RENEW_WINDOW_DAYS));
    expect(listingErrorText({ message: 'listing_not_editable' })).toMatch(/can't be edited/);
    expect(listingErrorText({ message: 'mime type text/plain is not supported' })).toMatch(/format/);
    expect(listingErrorText(new Error('boom'))).toMatch(/connection/);
  });
});
