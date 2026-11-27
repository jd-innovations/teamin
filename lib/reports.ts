/**
 * Report categories and targets (docs/moderation-design.md, sections 4 and 5). Category values match
 * the report_category enum; the stored reason is the optional details or, without them, the label.
 */
export type ReportCategory = 'spam' | 'scam' | 'harassment' | 'hate' | 'sexual' | 'violence' | 'prohibited_item' | 'impersonation' | 'other';

export type ReportTargetType = 'message' | 'listing' | 'user' | 'group' | 'event' | 'announcement' | 'group_file';

export interface ReportInput {
  category: ReportCategory;
  details: string;
}

export const REPORT_CATEGORY_LABEL: Record<ReportCategory, string> = {
  spam: 'Spam',
  scam: 'Scam or fraud',
  harassment: 'Harassment or bullying',
  hate: 'Hate speech',
  sexual: 'Sexual content',
  violence: 'Violence or threats',
  prohibited_item: 'Prohibited item',
  impersonation: 'Pretending to be someone else',
  other: 'Something else',
};

const ALL: ReportCategory[] = ['harassment', 'hate', 'sexual', 'violence', 'spam', 'scam', 'other'];

/** The categories offered for a target, most likely first. */
export function reportCategoriesFor(target: ReportTargetType): ReportCategory[] {
  if (target === 'listing') return ['prohibited_item', 'scam', 'spam', 'sexual', 'hate', 'other'];
  if (target === 'user') return ['harassment', 'hate', 'impersonation', 'scam', 'spam', 'sexual', 'violence', 'other'];
  return ALL;
}

export const REPORT_DETAILS_MAX = 500;

/** What goes in the reason column (1–500 characters): the details, or the category label. */
export function reportReason(input: ReportInput): string {
  const details = input.details.trim().slice(0, REPORT_DETAILS_MAX);
  return details || REPORT_CATEGORY_LABEL[input.category];
}
