import type { SiteRole } from '@/lib/admin';
import type { ReportCategory } from '@/lib/reports';
import { supabase } from '@/lib/supabase';

/**
 * Safety center data (admin dashboard phase 2, docs/safety-center-design.md). Every call is checked by the
 * database: staff only (is_staff), two-step session once required.
 */
function client() {
  if (!supabase) throw new Error('The admin dashboard needs Supabase configured (see .env.example).');
  return supabase;
}

export type SafetyTarget = 'message' | 'listing' | 'user' | 'group' | 'event' | 'announcement' | 'group_file';

export interface SafetyItem {
  kind: 'message' | 'content';
  reportId: string;
  targetType: SafetyTarget;
  category: ReportCategory;
  reason: string;
  status: 'open' | 'actioned' | 'dismissed';
  reportedAt: string;
  dueAt: string;
  resolvedAt: string | null;
  assignedTo: string | null;
  assigneeName: string | null;
  reporterId: string;
  reporterName: string | null;
  reportedUserId: string | null;
  reportedUserName: string | null;
  reportedRole: SiteRole | null;
  reportedBannedAt: string | null;
  reportedSuspendedUntil: string | null;
  receivedTotal: number;
  receivedActioned: number;
  reporterFiled: number;
  reporterDismissed: number;
  evidence: Record<string, unknown> | null;
  messageId: string | null;
  listingId: string | null;
  groupId: string | null;
  eventId: string | null;
  announcementId: string | null;
  fileId: string | null;
  filePath: string | null;
}

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export async function listSafetyQueue(includeResolved: boolean): Promise<SafetyItem[]> {
  const { data, error } = await client().rpc('admin_safety_queue', { p_include_resolved: includeResolved });
  if (error) throw error;
  return ((data as Record<string, unknown>[]) ?? []).map((r) => ({
    kind: r.kind as SafetyItem['kind'],
    reportId: String(r.report_id),
    targetType: r.target_type as SafetyTarget,
    category: r.category as ReportCategory,
    reason: String(r.reason ?? ''),
    status: r.status as SafetyItem['status'],
    reportedAt: String(r.reported_at),
    dueAt: String(r.due_at),
    resolvedAt: str(r.resolved_at),
    assignedTo: str(r.assigned_to),
    assigneeName: str(r.assignee_name),
    reporterId: String(r.reporter_id),
    reporterName: str(r.reporter_name),
    reportedUserId: str(r.reported_user_id),
    reportedUserName: str(r.reported_user_name),
    reportedRole: (str(r.reported_role) as SiteRole | null) ?? null,
    reportedBannedAt: str(r.reported_banned_at),
    reportedSuspendedUntil: str(r.reported_suspended_until),
    receivedTotal: Number(r.received_total ?? 0),
    receivedActioned: Number(r.received_actioned ?? 0),
    reporterFiled: Number(r.reporter_filed ?? 0),
    reporterDismissed: Number(r.reporter_dismissed ?? 0),
    evidence: (r.evidence as Record<string, unknown> | null) ?? null,
    messageId: str(r.message_id),
    listingId: str(r.listing_id),
    groupId: str(r.group_id),
    eventId: str(r.event_id),
    announcementId: str(r.announcement_id),
    fileId: str(r.file_id),
    filePath: str(r.file_path),
  }));
}

const reportTable = (kind: SafetyItem['kind']) => (kind === 'message' ? 'message_reports' : 'content_reports');

export async function assignReport(item: Pick<SafetyItem, 'kind' | 'reportId'>, userId: string | null): Promise<void> {
  const { error } = await client()
    .from(reportTable(item.kind))
    .update({ assigned_to: userId, assigned_at: userId ? new Date().toISOString() : null })
    .eq('id', item.reportId);
  if (error) throw error;
}

export async function resolveSafetyItem(item: Pick<SafetyItem, 'kind' | 'reportId'>, status: 'actioned' | 'dismissed', resolvedBy: string): Promise<void> {
  const { error } = await client()
    .from(reportTable(item.kind))
    .update({ status, resolved_at: new Date().toISOString(), resolved_by: resolvedBy })
    .eq('id', item.reportId);
  if (error) throw error;
}

/** Stops posting until `until`. The message is shown to the person: never quote a report. */
export async function suspendUser(id: string, until: Date, message: string): Promise<void> {
  const { error } = await client()
    .from('profiles')
    .update({ suspended_at: new Date().toISOString(), suspended_until: until.toISOString(), sanction_message: message })
    .eq('id', id);
  if (error) throw error;
}

/** Bans with an internal reason (staff only) and a message the person sees. */
export async function banWithMessage(id: string, internalReason: string, message: string): Promise<void> {
  const { error } = await client()
    .from('profiles')
    .update({ banned_at: new Date().toISOString(), banned_reason: internalReason, sanction_message: message })
    .eq('id', id);
  if (error) throw error;
}

export interface AdminAppeal {
  id: string;
  userId: string;
  userName: string | null;
  sanctionKind: 'ban' | 'suspension';
  sanctionStartedAt: string;
  message: string;
  status: 'open' | 'upheld' | 'overturned';
  response: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export async function listAppeals(): Promise<AdminAppeal[]> {
  const { data, error } = await client()
    .from('moderation_appeals')
    .select('id, user_id, sanction_kind, sanction_started_at, message, status, response, created_at, resolved_at, person:profiles!moderation_appeals_user_id_fkey(display_name)')
    .order('created_at', { ascending: true })
    .limit(300);
  if (error) throw error;
  return ((data as Record<string, unknown>[]) ?? []).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    userName: (r.person as { display_name: string } | null)?.display_name ?? null,
    sanctionKind: r.sanction_kind as AdminAppeal['sanctionKind'],
    sanctionStartedAt: String(r.sanction_started_at),
    message: String(r.message),
    status: r.status as AdminAppeal['status'],
    response: str(r.response),
    createdAt: String(r.created_at),
    resolvedAt: str(r.resolved_at),
  }));
}

export async function resolveAppeal(id: string, decision: 'upheld' | 'overturned', response: string): Promise<void> {
  const { error } = await client().rpc('resolve_appeal', { p_appeal: id, p_decision: decision, p_response: response });
  if (error) throw error;
}

export interface FilterTerm {
  term: string;
  severity: 'hate' | 'profanity';
  active: boolean;
}

export async function listFilterTerms(): Promise<FilterTerm[]> {
  const { data, error } = await client().rpc('admin_list_terms');
  if (error) throw error;
  return (data as FilterTerm[]) ?? [];
}

export async function upsertFilterTerm(term: string, severity: FilterTerm['severity']): Promise<void> {
  const { error } = await client().rpc('admin_upsert_term', { p_term: term, p_severity: severity });
  if (error) throw error;
}

export async function setFilterTermActive(term: string, active: boolean): Promise<void> {
  const { error } = await client().rpc('admin_set_term_active', { p_term: term, p_active: active });
  if (error) throw error;
}

export async function testFilterText(text: string): Promise<FilterTerm['severity'] | null> {
  const { data, error } = await client().rpc('admin_test_text', { p_text: text });
  if (error) throw error;
  return (data as FilterTerm['severity'] | null) ?? null;
}

/** Messages shown to a suspended or banned person, by report category. Fixed text: never a report quote. */
export const SANCTION_MESSAGES: Record<ReportCategory, string> = {
  child_safety: 'Behavior that puts minors at risk isn’t allowed on TeamIn.',
  spam: 'Spam and repeated unwanted posts aren’t allowed on TeamIn.',
  scam: 'Scams and misleading listings or offers aren’t allowed on TeamIn.',
  harassment: 'Harassment and bullying aren’t allowed on TeamIn.',
  hate: 'Hate speech isn’t allowed on TeamIn.',
  sexual: 'Sexual content isn’t allowed on TeamIn.',
  violence: 'Threats and violent content aren’t allowed on TeamIn.',
  prohibited_item: 'That item isn’t allowed in the TeamIn marketplace.',
  impersonation: 'Pretending to be someone else isn’t allowed on TeamIn.',
  other: 'Your activity broke the TeamIn Community Guidelines.',
};

/** "3h 20m left", "Overdue 2h", for a due time. */
export function dueLabel(dueAt: string, now = Date.now()): { text: string; overdue: boolean } {
  const ms = new Date(dueAt).getTime() - now;
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const span = h > 0 ? `${h}h ${m}m` : `${m}m`;
  return ms >= 0 ? { text: `${span} left`, overdue: false } : { text: `Overdue ${span}`, overdue: true };
}
