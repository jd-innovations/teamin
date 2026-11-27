import { inAppPath, splitLinks } from '@/lib/links';

describe('splitLinks', () => {
  it('finds http(s) links and leaves the rest as text', () => {
    expect(splitLinks('Join us: https://jointeamin.com/groups/join?code=HAWK42.')).toEqual([
      { text: 'Join us: ' },
      { text: 'https://jointeamin.com/groups/join?code=HAWK42', url: 'https://jointeamin.com/groups/join?code=HAWK42' },
      { text: '.' },
    ]);
  });

  it('handles several links and text without links', () => {
    expect(splitLinks('no links here')).toEqual([{ text: 'no links here' }]);
    expect(splitLinks('a http://x.com b https://y.org/c').filter((p) => p.url).map((p) => p.url)).toEqual(['http://x.com', 'https://y.org/c']);
  });

  it('never links other schemes', () => {
    for (const text of ['javascript:alert(1)', 'tel:5551234', 'teamjoined://groups/1', 'data:text/html,hi', 'https://']) {
      expect(splitLinks(text).some((p) => p.url)).toBe(false);
    }
  });
});

describe('inAppPath', () => {
  it('opens TeamIn addresses in the app', () => {
    expect(inAppPath('https://jointeamin.com/groups/join?code=HAWK42')).toBe('/groups/join?code=HAWK42');
    expect(inAppPath('https://WWW.jointeamin.com')).toBe('/');
  });

  it('sends everything else to the browser', () => {
    expect(inAppPath('https://jointeamin.com.evil.com/groups')).toBeNull();
    expect(inAppPath('https://user@jointeamin.com/x')).toBeNull();
    expect(inAppPath('http://jointeamin.com/groups')).toBeNull();
    expect(inAppPath('https://jointeamin.com//evil.com')).toBeNull();
    expect(inAppPath('https://example.com/')).toBeNull();
  });
});
