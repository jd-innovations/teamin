import { broadcastErrorText, isInAppLink } from '@/lib/adminMessages';

describe('isInAppLink', () => {
  it('accepts TeamIn paths', () => {
    expect(isInAppLink('/schedule')).toBe(true);
    expect(isInAppLink('/listings/123?tab=photos')).toBe(true);
    expect(isInAppLink('/')).toBe(true);
  });

  it('refuses other sites and tricks', () => {
    expect(isInAppLink('https://evil.example')).toBe(false);
    expect(isInAppLink('//evil.example')).toBe(false);
    expect(isInAppLink('javascript:alert(1)')).toBe(false);
    expect(isInAppLink('schedule')).toBe(false);
    expect(isInAppLink(`/${'a'.repeat(250)}`)).toBe(false);
  });
});

describe('broadcastErrorText', () => {
  it('explains the mailing address requirement', () => {
    expect(broadcastErrorText({ message: 'mailing_address_required' })).toMatch(/mailing address/);
  });
});
