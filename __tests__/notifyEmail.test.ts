import { FOOTERS, renderEmail, safeUrl } from '../supabase/functions/notify/email';

const base = {
  heading: 'Practice is cancelled',
  lines: ['Tigers cancelled this practice.', 'It was Tue, Dec 1, 6:00 PM CST at Field 3.'],
  button: { label: 'Open in TeamIn', url: 'https://jointeamin.com/groups/g1' },
  footer: FOOTERS.member,
  logoUrl: 'https://jointeamin.com/brand/teamin-email-badge.png',
};

describe('renderEmail', () => {
  it('builds a full document with logo, heading, lines, button and footer', () => {
    const { html } = renderEmail(base);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('src="https://jointeamin.com/brand/teamin-email-badge.png"');
    expect(html).toContain('alt="TeamIn"');
    expect(html).toContain('>Practice is cancelled</h1>');
    expect(html).toContain('Tigers cancelled this practice.');
    expect(html).toContain('href="https://jointeamin.com/groups/g1"');
    expect(html).toContain('Me &gt; Notifications');
  });

  it('uses the first line as the hidden inbox preview by default', () => {
    const { html } = renderEmail(base);
    expect(html).toMatch(/display:none[^>]*>Tigers cancelled this practice\.<\/div>/);
    expect(renderEmail({ ...base, preheader: 'Custom' }).html).toMatch(/display:none[^>]*>Custom<\/div>/);
  });

  it('escapes member-written text everywhere it appears', () => {
    const { html } = renderEmail({ ...base, heading: '<b>Hi</b>', lines: ['"quoted" & <script>alert(1)</script>'] });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>Hi</b>');
    expect(html).toContain('&lt;b&gt;Hi&lt;/b&gt;');
    expect(html).toContain('&quot;quoted&quot; &amp; &lt;script&gt;');
  });

  it('drops a button or footer link that is not http(s)', () => {
    const { html, text } = renderEmail({
      ...base,
      button: { label: 'Open', url: 'javascript:alert(1)' },
      footerLink: { label: 'Unsubscribe', url: 'data:text/html,x' },
    });
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('data:text');
    expect(text).not.toContain('javascript:');
  });

  it('writes a plain-text part with the link and the footer', () => {
    const { text } = renderEmail({ ...base, footerLink: { label: 'Unsubscribe', url: 'https://jointeamin.com/unsubscribe/t' } });
    expect(text.split('\n')[0]).toBe('Practice is cancelled');
    expect(text).toContain('Open in TeamIn: https://jointeamin.com/groups/g1');
    expect(text).toContain(FOOTERS.member);
    expect(text).toContain('Unsubscribe: https://jointeamin.com/unsubscribe/t');
  });

  it('works without a button', () => {
    const { html, text } = renderEmail({ ...base, button: null });
    expect(html).not.toContain('<a href');
    expect(text).not.toContain('Open in TeamIn');
  });
});

describe('safeUrl', () => {
  it('allows only http and https', () => {
    expect(safeUrl('https://jointeamin.com/x')).toBe('https://jointeamin.com/x');
    expect(safeUrl('http://localhost:8081/')).toBe('http://localhost:8081/');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('//evil.example')).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
});
