import { supabase } from '@/lib/supabase';
import { moderationErrorText } from '@/lib/moderation';

/**
 * Custom join codes and join requests (docs/join-requests-design.md). The rules here only give quick feedback while
 * typing; the server checks everything again. Join requests need Supabase; there is no mock.
 */

function client() {
  if (!supabase) throw new Error('needs_supabase');
  return supabase;
}

// Codes ----------------------------------------------------------------------------------------

export const CODE_MIN = 6;
export const CODE_MAX = 12;

/** Letters and digits only, upper case (spaces and dashes dropped). */
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** A join code someone typed or got in a link: 6 to 12 letters and digits. */
export function isJoinCodeShape(code: string): boolean {
  return /^[A-Z0-9]{6,12}$/.test(code);
}

const RESERVED = /(TEAMIN|TEAMJOIN|ADMIN|SUPPORT|STAFF|MODERAT|OFFICIAL|APPLE|GOOGLE)/;

/** Why a custom code can't be used, or null if it looks fine (the server still checks it's free and clean). */
export function customCodeProblem(raw: string): string | null {
  const code = cleanCode(raw);
  if (code.length < CODE_MIN) return `At least ${CODE_MIN} letters and numbers.`;
  if (code.length > CODE_MAX) return `At most ${CODE_MAX} letters and numbers.`;
  if (!/[0-9]/.test(code)) return 'Add at least one number.';
  if (RESERVED.test(code)) return "That code isn't available.";
  return null;
}

/** Saves a custom code. 'taken' means another team has it (or one that looks the same). */
export async function setJoinCode(groupId: string, code: string): Promise<'ok' | 'taken'> {
  const { data, error } = await client().rpc('set_join_code', { p_group: groupId, p_code: cleanCode(code) });
  if (error) throw error;
  return data === 'taken' ? 'taken' : 'ok';
}

export async function setApproveMembers(groupId: string, on: boolean): Promise<void> {
  const { error } = await client().rpc('set_group_approval', { p_group: groupId, p_on: on });
  if (error) throw error;
}

// Requests -------------------------------------------------------------------------------------

export interface JoinRequest {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
}

/** A team's waiting requests, oldest first (team admins only). */
export async function loadJoinRequests(groupId: string): Promise<JoinRequest[]> {
  const { data, error } = await client().rpc('group_join_requests', { p_group: groupId });
  if (error) throw error;
  return ((data as { id: string; user_id: string; display_name: string; avatar_url: string | null; created_at: string }[]) ?? []).map((r) => ({
    id: r.id,
    userId: r.user_id,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    createdAt: r.created_at,
  }));
}

export async function decideJoinRequest(requestId: string, approve: boolean): Promise<void> {
  const { error } = await client().rpc('decide_join_request', { p_request: requestId, p_approve: approve });
  if (error) throw error;
}

export interface MyJoinRequest {
  id: string;
  groupId: string;
  groupName: string;
  createdAt: string;
}

/** The signed-in person's waiting requests. Empty without Supabase. */
export async function loadMyJoinRequests(): Promise<MyJoinRequest[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_join_requests');
  if (error) throw error;
  return ((data as { id: string; group_id: string; group_name: string; created_at: string }[]) ?? []).map((r) => ({
    id: r.id,
    groupId: r.group_id,
    groupName: r.group_name,
    createdAt: r.created_at,
  }));
}

export async function cancelJoinRequest(requestId: string): Promise<void> {
  const { error } = await client().rpc('cancel_join_request', { p_request: requestId });
  if (error) throw error;
}

/** "Used the code · 2 h ago" style time for a request. */
export function requestAge(iso: string, now: number = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function joinCodeErrorText(e: unknown): string {
  const moderation = moderationErrorText(e);
  if (moderation) return moderation;
  const err = e as { code?: string; message?: string } | null;
  const msg = err?.message ?? '';
  if (msg.includes('code_change_limit')) return 'Too many tries. Wait an hour and try again.';
  if (msg.includes('code_needs_digit')) return 'Add at least one number.';
  if (msg.includes('code_length')) return `Use ${CODE_MIN} to ${CODE_MAX} letters and numbers.`;
  if (msg.includes('code_not_allowed')) return "That code isn't available.";
  if (msg.includes('request_closed') || err?.code === 'P0029') return 'That request was already handled or has expired.';
  if (msg.includes('request_limit')) return 'Too many join requests today. Try again tomorrow.';
  if (msg.includes('account_banned') || msg.includes('account_suspended')) return 'Your account is suspended.';
  if (err?.code === '42501' || msg.includes('not_allowed')) return "You don't have permission to do that.";
  return 'Something went wrong. Check your connection and try again.';
}
