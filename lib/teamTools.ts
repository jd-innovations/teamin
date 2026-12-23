import * as Crypto from 'expo-crypto';

import type { GroupRole } from '@/lib/groups';
import { imageTransform } from '@/lib/imageSize';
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

/** emailAll: also email every member who allows email ("Email everyone"; 3 a day per group). */
export async function postAnnouncement(groupId: string, authorId: string, body: string, emailAll = false): Promise<void> {
  const row = { group_id: groupId, author_id: authorId, body: body.trim(), ...(emailAll ? { email_all: true } : null) };
  const { error } = await client().from('announcements').insert(row);
  if (error) throw error;
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const { error } = await client().from('announcements').delete().eq('id', id);
  if (error) throw error;
}

// Announcement reactions (docs/reactions-design.md) -------------------------------------------

export interface AnnouncementReaction {
  announcementId: string;
  userId: string;
  emoji: string;
}

export async function loadAnnouncementReactions(announcementIds: string[]): Promise<AnnouncementReaction[]> {
  if (announcementIds.length === 0) return [];
  const { data, error } = await client()
    .from('announcement_reactions')
    .select('announcement_id, user_id, emoji, created_at')
    .in('announcement_id', announcementIds)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return ((data as { announcement_id: string; user_id: string; emoji: string }[]) ?? []).map((r) => ({
    announcementId: r.announcement_id,
    userId: r.user_id,
    emoji: r.emoji,
  }));
}

/** Adds or removes your own reaction. The server fills in who you are. */
export async function setAnnouncementReaction(announcementId: string, userId: string, emoji: string, add: boolean): Promise<void> {
  const table = client().from('announcement_reactions');
  const { error } = add
    ? await table.insert({ announcement_id: announcementId, emoji })
    : await table.delete().eq('announcement_id', announcementId).eq('user_id', userId).eq('emoji', emoji);
  // 23505: already there (a second device or a double tap), which is what we wanted.
  if (error && error.code !== '23505') throw error;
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

export function isPhotoFile(file: Pick<GroupFile, 'contentType'>): boolean {
  return file.contentType.startsWith('image/');
}

/** One-hour link to the file as uploaded: PDFs download, photos show in the browser. */
export async function groupFileUrl(file: GroupFile): Promise<string> {
  const { data, error } = await client()
    .storage.from(FILES_BUCKET)
    .createSignedUrl(file.storagePath, 60 * 60, file.contentType === 'application/pdf' ? { download: `${file.name}.pdf` } : undefined);
  if (error || !data) throw error ?? new Error('no_url');
  return data.signedUrl;
}

/** One-hour link to a photo, sized for the full-screen viewer. */
export async function groupPhotoUrl(file: GroupFile): Promise<string> {
  const { data, error } = await client()
    .storage.from(FILES_BUCKET)
    .createSignedUrl(file.storagePath, 60 * 60, { transform: imageTransform('zoom') });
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

// Reminders (docs/remind-design.md) -----------------------------------------------------------

export interface EventReminder {
  sentAt: string;
  /** Who this reminder went to. */
  recipients: Set<string>;
  /** Sent by the team's automatic reminders (no sender), not an organizer's tap. */
  automatic: boolean;
}

/** The newest reminder for an event, or null. Only organizers can read reminders (RLS). */
export async function loadLastReminder(eventId: string): Promise<EventReminder | null> {
  const { data, error } = await client()
    .from('event_reminders')
    .select('created_at, sent_by, event_reminder_recipients(user_id)')
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const row = data as { created_at: string; sent_by: string | null; event_reminder_recipients: { user_id: string }[] | null } | null;
  if (!row) return null;
  return {
    sentAt: row.created_at,
    recipients: new Set((row.event_reminder_recipients ?? []).map((r) => r.user_id)),
    automatic: row.sent_by === null,
  };
}

/** Reminds everyone on the team who hasn't answered (the server works out who). Once per event per day. */
export async function remindUnanswered(eventId: string): Promise<{ sentAt: string; count: number }> {
  const { data, error } = await client().rpc('remind_unanswered', { p_event_id: eventId });
  if (error) throw error;
  const row = (data as { sent_at: string; recipients: number }[] | null)?.[0];
  if (!row) throw new Error('remind_failed');
  return { sentAt: row.sent_at, count: row.recipients };
}

// Email and promotion preferences moved to lib/notificationPrefs.ts (Me > Notifications).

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
  if (msg.includes('remind_group_limit')) return 'This team has sent 10 reminders today. Try again tomorrow.';
  if (msg.includes('remind_limit')) return 'Someone already reminded people about this event today. You can remind again tomorrow.';
  if (msg.includes('event_started') || err?.code === 'P0027') return 'This event has already started.';
  if (msg.includes('nobody_to_remind') || err?.code === 'P0028') return 'Everyone has answered already.';
  if (msg.includes('counted_as_going') || err?.code === 'P0030') return 'Everyone without an answer already counts as going, so there is nobody to remind.';
  if (msg.includes('announcement_email_limit')) return 'This group has emailed 3 announcements today. Post it without email, or try again tomorrow.';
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
