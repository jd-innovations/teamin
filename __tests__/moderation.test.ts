import { OBJECTIONABLE_TEXT, TERMS_REQUIRED_TEXT, isObjectionableError, moderationErrorText } from '@/lib/moderation';
import { REPORT_CATEGORY_LABEL, REPORT_DETAILS_MAX, reportCategoriesFor, reportReason } from '@/lib/reports';
import { TERMS_VERSION } from '@/lib/terms';

describe('moderationErrorText', () => {
  it('maps the filter and terms errors by code or message', () => {
    expect(moderationErrorText({ code: 'P0020', message: 'objectionable_content' })).toBe(OBJECTIONABLE_TEXT);
    expect(moderationErrorText({ message: 'objectionable_content' })).toBe(OBJECTIONABLE_TEXT);
    expect(moderationErrorText({ code: 'P0021' })).toBe(TERMS_REQUIRED_TEXT);
    expect(isObjectionableError(new Error('objectionable_content'))).toBe(true);
  });

  it('ignores everything else', () => {
    expect(moderationErrorText({ code: '23505', message: 'duplicate key' })).toBeNull();
    expect(moderationErrorText(null)).toBeNull();
    expect(moderationErrorText('boom')).toBeNull();
  });
});

describe('reportReason', () => {
  it('uses the details, trimmed and capped', () => {
    expect(reportReason({ category: 'spam', details: '  posts links  ' })).toBe('posts links');
    expect(reportReason({ category: 'spam', details: 'x'.repeat(600) })).toHaveLength(REPORT_DETAILS_MAX);
  });

  it('falls back to the category label so the reason is never empty', () => {
    expect(reportReason({ category: 'hate', details: '   ' })).toBe(REPORT_CATEGORY_LABEL.hate);
  });
});

describe('reportCategoriesFor', () => {
  it('offers prohibited items for listings and impersonation for members only', () => {
    expect(reportCategoriesFor('listing')).toContain('prohibited_item');
    expect(reportCategoriesFor('user')).toContain('impersonation');
    expect(reportCategoriesFor('message')).not.toContain('prohibited_item');
    for (const t of ['message', 'listing', 'user', 'group', 'event', 'announcement', 'group_file'] as const) {
      expect(reportCategoriesFor(t)).toContain('other');
    }
  });
});

it('has a terms version the database accepts', () => {
  // app.current_terms_version() in supabase/migrations/20261002000003_terms_v2.sql returns 2 (lessons section).
  expect(TERMS_VERSION).toBe(2);
});
