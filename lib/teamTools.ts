import * as Crypto from 'expo-crypto';

import type { GroupRole } from '@/lib/groups';
import { readGroupFile, type GroupFileType } from '@/lib/imageUpload';
import { INVITE_ORIGIN } from '@/lib/invite';
import { supabase } from '@/lib/supabase';
import { moderationErrorText } from '@/lib/moderation';

/**
 * Team tools data access (docs/team-tools-design.md): attendance, game results, sign-up slots,
 * announcements, roles, group files, the calendar link and the email preference.
 *
 * These need Supabase; there is no mock. Every permission is enforced on the server (RLS and
 * RPCs); the client only hides controls people can't use.
 */

function client() {
  if (!supabase) throw new Error('needs_supabase');
  return supabase;
}

/** Admins and co-managers run the schedule. (Role changes live in lib/groups: setMemberRole.) */
export const canManage = (role: GroupRole | null | undefined) => role === 'admin' || role === 'manager';

// Attendance -----------------------------------------------------------------------------------

export type AttendanceStatus = 'present' | 'absent';

export async function loadAttendance(eventId: string): Promise<Map<string, AttendanceStatus>> {
  const { data, error } = await client().from('event_attendance').select('user_id, status').eq('event_id', eventId);
  if (error) throw error;
  return new Map(((data as { user_id: string; status: AttendanceStatus }[]) ?? []).map((r) => [r.user_id, r.status]));
}

export async function setAttendance(eventId: string, userId: string, status: AttendanceStatus | null): Promise<void> {
  const { error } = await client().rpc('set_attendance', { p_event_id: eventId, p_user_id: userId, p_status: status });
  if (error) throw error;
}

// Game results ---------------------------------------------------------------------------------

export interface GameResultRow {
  eventId: string;
  title: string;
  opponent: string;
  startsAt: string;
  scoreUs: number;
  scoreThem: number;
}

export async function setGameResult(eventId: string, input: { opponent: string; scoreUs: number | null; scoreThem: number | null }): Promise<void> {
  const { error } = await client()
    .from('events')
    .update({ opponent: input.opponent.trim(), score_us: input.scoreUs, score_them: input.scoreThem })
    .eq('id', eventId);
  if (error) throw error;
}

export async function loadGameResults(groupId: string): Promise<GameResultRow[]> {
  const { data, error } = await client()
    .from('group_game_results')
    .select('event_id, title, opponent, starts_at, score_us, score_them')
    .eq('group_id', groupId)
    .order('starts_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return ((data as { event_id: string; title: string; opponent: string; starts_at: string; score_us: number; score_them: number }[]) ?? []).map((r) => ({
    eventId: r.event_id,
    title: r.title,
    opponent: r.opponent,
    startsAt: r.starts_at,
    scoreUs: r.score_us,
    scoreThem: r.score_them,
  }));
}

// Sign-up slots --------------------------------------------------------------------------------

export interface Slot {
  id: string;
  label: string;
  spots: number;
  claimedBy: string[];
}

export const SLOT_LABEL_MAX = 60;
export const SLOTS_PER_EVENT = 20;

export async function loadSlots(eventId: string): Promise<Slot[]> {
  const { data, error } = await client()
    .from('event_slots')
    .select('id, label, spots, position, created_at, event_slot_claims(user_id, claimed_at)')
    .eq('event_id', eventId)
    .order('position')
    .order('created_at');
  if (error) throw error;
  return (
    (data as { id: string; label: string; spots: number; event_slot_claims: { user_id: string; claimed_at: string }[] }[]) ?? []
  ).map((s) => ({
    id: s.id,
    label: s.label,
    spots: s.spots,
    claimedBy: [...s.event_slot_claims].sort((a, b) => a.claimed_at.localeCompare(b.claimed_at)).map((c) => c.user_id),
  }));
}

export async function addSlot(eventId: string, label: string, spots: number, position: number): Promise<void> {
  const { error } = await client().from('event_slots').insert({ event_id: eventId, label: label.trim(), spots, position });
  if (error) throw error;
}

export async function removeSlot(slotId: string): Promise<void> {
  const { error } = await client().from('event_slots').delete().eq('id', slotId);
  if (error) throw error;
}

export async function claimSlot(slotId: string): Promise<void> {
  const { error } = await client().rpc('claim_slot', { p_slot_id: slotId });
  if (error) throw error;
}

export async function releaseSlot(slotId: string): Promise<void> {
  const { error } = await client().rpc('release_slot', { p_slot_id: slotId });
  if (error) throw error;
}

// Announcements --------------------------------------------------------------------------------

export interface Announcement {
  id: string;
  groupId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export const ANNOUNCEMENT_MAX = 1000;

export async function loadAnnouncements(groupId: string, limit = 20): Promise<Announcement[]> {
  const { data, error } = await client()
    .from('announcements')
    .select('id, group_id, author_id, body, created_at')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data as { id: string; group_id: string; author_id: string; body: string; created_at: string }[]) ?? []).map((r) => ({
    id: r.id,
    groupId: r.group_id,
    authorId: r.author_id,
    body: r.body,
    createdAt: r.created_at,
  }));
}

export async function postAnnouncement(groupId: string, authorId: string, body: string): Promise<void> {
  const { error } = await client().from('announcements').insert({ group_id: groupId, author_id: authorId, body: body.trim() });
  if (error) throw error;
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const { error } = await client().from('announcements').delete().eq('id', id);
  if (error) throw error;
}

// Group files ----------------------------------------------------------------------------------

export interface GroupFile {
  id: string;
  groupId: string;
  storagePath: string;
  name: string;
  contentType: GroupFileType;
  sizeBytes: number;
  createdAt: string;
}

const FILES_BUCKET = 'group-files';
export const FILE_MAX_BYTES = 10 * 1024 * 1024;

export async function loadGroupFiles(groupId: string): Promise<GroupFile[]> {
  const { data, error } = await client()
    .from('group_files')
    .select('id, group_id, storage_path, name, content_type, size_bytes, created_at')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (
    (data as { id: string; group_id: string; storage_path: string; name: string; content_type: GroupFileType; size_bytes: number; created_at: string }[]) ?? []
  ).map((r) => ({
    id: r.id,
    groupId: r.group_id,
    storagePath: r.storage_path,
    name: r.name,
    contentType: r.content_type,
    sizeBytes: r.size_bytes,
    createdAt: r.created_at,
  }));
}

/** Display name from a picked file's name: no folders, no extension, 1–120 characters. */
export function fileDisplayName(pickedName: string | null | undefined, fallback: string): string {
  const base = (pickedName ?? '').split(/[\\/]/).pop() ?? '';
  const name = base.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (name || fallback).slice(0, 120);
}

export async function uploadGroupFile(groupId: string, userId: string, uri: string, name: string): Promise<void> {
  const file = await readGroupFile(uri);
  if (file.body.byteLength > FILE_MAX_BYTES) throw Object.assign(new Error('The object exceeded the maximum allowed size'), { statusCode: '413' });
  const path = `${groupId}/${Crypto.randomUUID()}.${file.ext}`;
  const c = client();
  const { error: uploadError } = await c.storage.from(FILES_BUCKET).upload(path, file.body, { contentType: file.contentType, upsert: false });
  if (uploadError) throw uploadError;
  const { error } = await c.from('group_files').insert({
    group_id: groupId,
    storage_path: path,
    name,
    content_type: file.contentType,
    size_bytes: file.body.byteLength,
    uploaded_by: userId,
  });
  if (error) {
    // Don't leave an unlisted file behind.
    await c.storage.from(FILES_BUCKET).remove([path]);
    throw error;
  }
}

/** One-hour link to open the file. */
export async function groupFileUrl(file: GroupFile): Promise<string> {
  const { data, error } = await client()
    .storage.from(FILES_BUCKET)
    .createSignedUrl(file.storagePath, 60 * 60, file.contentType === 'application/pdf' ? { download: `${file.name}.pdf` } : undefined);
  if (error || !data) throw error ?? new Error('no_url');
  return data.signedUrl;
}

export async function deleteGroupFile(file: GroupFile): Promise<void> {
  const c = client();
  const { error } = await c.from('group_files').delete().eq('id', file.id);
  if (error) throw error;
  await c.storage.from(FILES_BUCKET).remove([file.storagePath]);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Calendar link --------------------------------------------------------------------------------

/**
 * https URL of a calendar feed token, on our own domain: vercel.json rewrites /calendar/<token> to the
 * `calendar` edge function (?t=<token>), so subscribers never see the Supabase host. Links made before
 * 2026-11-27 point at the function directly and keep working. Calendar apps subscribe through
 * webcal:// (see webcalUrl).
 */
export function calendarFeedUrl(token: string): string {
  return `${INVITE_ORIGIN}/calendar/${encodeURIComponent(token)}`;
}

export const webcalUrl = (httpsUrl: string) => httpsUrl.replace(/^https:\/\//, 'webcal://');

export async function hasCalendarFeed(): Promise<boolean> {
  const { data, error } = await client().rpc('has_calendar_feed');
  if (error) throw error;
  return data === true;
}

/** Creates or replaces the link. The old one stops working right away. Returns the new URL. */
export async function resetCalendarFeed(): Promise<string> {
  const { data, error } = await client().rpc('reset_calendar_feed');
  if (error || typeof data !== 'string') throw error ?? new Error('no_token');
  return calendarFeedUrl(data);
}

export async function removeCalendarFeed(): Promise<void> {
  const { error } = await client().rpc('remove_calendar_feed');
  if (error) throw error;
}

// Email preference -----------------------------------------------------------------------------

export async function loadEmailEnabled(userId: string): Promise<boolean> {
  const { data, error } = await client().from('user_settings').select('email_enabled').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return (data as { email_enabled: boolean } | null)?.email_enabled ?? true;
}

export async function saveEmailEnabled(userId: string, enabled: boolean): Promise<void> {
  const { error } = await client().from('user_settings').upsert({ user_id: userId, email_enabled: enabled, updated_at: new Date().toISOString() });
  if (error) throw error;
}

// "Offers and news" (promotional broadcasts, docs/messages-design.md): off until the person turns it on.

export async function loadMarketingOptIn(userId: string): Promise<boolean> {
  const { data, error } = await client().from('user_settings').select('marketing_opt_in').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return (data as { marketing_opt_in: boolean } | null)?.marketing_opt_in ?? false;
}

export async function saveMarketingOptIn(userId: string, enabled: boolean): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await client()
    .from('user_settings')
    .upsert({ user_id: userId, marketing_opt_in: enabled, marketing_opt_in_at: enabled ? now : null, updated_at: now });
  if (error) throw error;
}

// Errors ---------------------------------------------------------------------------------------

/** User copy for a failed group-file upload. */
export function fileUploadErrorText(e: unknown): string {
  const moderation = moderationErrorText(e);
  if (moderation) return moderation;
  const err = e as { message?: string; statusCode?: string | number } | null;
  const msg = err?.message ?? '';
  if (e instanceof Error && msg === 'unsupported_image') return "That file type isn't supported. Use a PDF, JPEG or PNG.";
  if (/mime type|invalid_mime/i.test(msg)) return "That file type isn't supported. Use a PDF, JPEG or PNG.";
  if (/maximum allowed size|too large/i.test(msg) || String(err?.statusCode) === '413') return 'That file is over 10 MB.';
  return teamToolsErrorText(e);
}

export function teamToolsErrorText(e: unknown): string {
  const moderation = moderationErrorText(e);
  if (moderation) return moderation;
  const err = e as { code?: string; message?: string } | null;
  const msg = err?.message ?? '';
  if (msg.includes('slot_full') || err?.code === 'P0014') return 'That slot just filled up.';
  if (msg.includes('too_many_slots') || err?.code === 'P0013') return `An event can have up to ${SLOTS_PER_EVENT} sign-up slots.`;
  if (msg.includes('announcement_limit')) return 'This group has posted 10 announcements today. Try again tomorrow.';
  if (msg.includes('not_started') || err?.code === 'P0011') return 'Attendance opens 30 minutes before the start.';
  if (msg.includes('too_many_files') || err?.code === 'P0015') return 'This group has 200 files. Remove some first.';
  if (msg.includes('events_result_games_only')) return 'Scores are for games only.';
  if (msg.includes('account_banned')) return 'Your account is suspended.';
  if (err?.code === '42501' || msg.includes('row-level security') || msg.includes('not_allowed') || msg.includes('not_a_manager')) {
    return "You don't have permission to do that.";
  }
  return 'Something went wrong. Check your connection and try again.';
}
