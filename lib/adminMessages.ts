import { supabase } from '@/lib/supabase';

/**
 * Messages (admin dashboard phase 4, docs/messages-design.md): broadcasts, in-app banners, the notification log and
 * the mailing address. Admins only; the database checks every call.
 */
function client() {
  if (!supabase) throw new Error('The admin dashboard needs Supabase configured (see .env.example).');
  return supabase;
}

export type BroadcastKind = 'announcement' | 'promotion';
export type BroadcastChannels = 'push' | 'email' | 'push_email';
export type BroadcastStatus = 'draft' | 'scheduled' | 'queued' | 'sending' | 'sent' | 'cancelled' | 'failed';

export type Audience =
  | { type: 'all' | 'ios' | 'web' }
  | { type: 'group'; group_id: string }
  | { type: 'active_days' | 'inactive_days' | 'new_days'; days: number };

export interface Broadcast {
  id: string;
  kind: BroadcastKind;
  channels: BroadcastChannels;
  audience: Audience;
  title: string;
  body: string;
  link: string | null;
  status: BroadcastStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  recipients: number;
  pushSent: number;
  pushFailed: number;
  emailSent: number;
  emailFailed: number;
  lastError: string | null;
  createdAt: string;
}

export interface BroadcastDraft {
  kind: BroadcastKind;
  channels: BroadcastChannels;
  audience: Audience;
  title: string;
  body: string;
  link: string | null;
}

export const TITLE_MAX = 65;
export const BODY_MAX = 1000;
export const BANNER_MAX = 160;

/** In-app paths only, so TeamIn's name can't be used to send people elsewhere. Mirrors the database check. */
export const isInAppLink = (link: string) => /^\/[A-Za-z0-9/_?=&.%-]*$/.test(link) && !link.startsWith('//') && link.length <= 200;

const toBroadcast = (r: Record<string, unknown>): Broadcast => ({
  id: String(r.id),
  kind: r.kind as BroadcastKind,
  channels: r.channels as BroadcastChannels,
  audience: r.audience as Audience,
  title: String(r.title),
  body: String(r.body),
  link: (r.link as string | null) ?? null,
  status: r.status as BroadcastStatus,
  scheduledAt: (r.scheduled_at as string | null) ?? null,
  startedAt: (r.started_at as string | null) ?? null,
  finishedAt: (r.finished_at as string | null) ?? null,
  recipients: Number(r.recipients ?? 0),
  pushSent: Number(r.push_sent ?? 0),
  pushFailed: Number(r.push_failed ?? 0),
  emailSent: Number(r.email_sent ?? 0),
  emailFailed: Number(r.email_failed ?? 0),
  lastError: (r.last_error as string | null) ?? null,
  createdAt: String(r.created_at),
});

export async function listBroadcasts(): Promise<Broadcast[]> {
  const { data, error } = await client().from('broadcasts').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return ((data as Record<string, unknown>[]) ?? []).map(toBroadcast);
}

export async function saveBroadcast(draft: BroadcastDraft, id?: string): Promise<Broadcast> {
  const row = { kind: draft.kind, channels: draft.channels, audience: draft.audience, title: draft.title.trim(), body: draft.body.trim(), link: draft.link?.trim() || null };
  const q = id ? client().from('broadcasts').update(row).eq('id', id) : client().from('broadcasts').insert({ ...row, status: 'draft' });
  const { data, error } = await q.select('*').single();
  if (error) throw error;
  return toBroadcast(data as Record<string, unknown>);
}

export async function scheduleBroadcast(id: string, at: Date): Promise<void> {
  const { error } = await client().from('broadcasts').update({ status: 'scheduled', scheduled_at: at.toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function cancelBroadcast(id: string): Promise<void> {
  const { error } = await client().from('broadcasts').update({ status: 'cancelled' }).eq('id', id);
  if (error) throw error;
}

export async function sendBroadcastNow(id: string): Promise<void> {
  const { error } = await client().rpc('admin_send_broadcast', { p_id: id });
  if (error) throw error;
}

export async function sendBroadcastTest(id: string): Promise<void> {
  const { error } = await client().rpc('admin_test_broadcast', { p_id: id });
  if (error) throw error;
}

export interface AudienceCount {
  people: number;
  pushReachable: number;
  emailReachable: number;
}

export async function countAudience(kind: BroadcastKind, audience: Audience): Promise<AudienceCount> {
  const { data, error } = await client().rpc('admin_broadcast_count', { p_kind: kind, p_audience: audience });
  if (error) throw error;
  const r = ((data as Record<string, unknown>[]) ?? [])[0] ?? {};
  return { people: Number(r.people ?? 0), pushReachable: Number(r.push_reachable ?? 0), emailReachable: Number(r.email_reachable ?? 0) };
}

export function broadcastErrorText(e: unknown): string {
  const msg = (e as { message?: string } | null)?.message ?? '';
  if (msg.includes('mailing_address_required')) return 'Add a mailing address (below) before sending promotional email.';
  if (msg.includes('not_sendable')) return 'This broadcast was already sent or cancelled.';
  if (msg.includes('invalid_schedule')) return 'Pick a time in the future.';
  if (msg.includes('broadcast_locked')) return "A broadcast can't be edited after it's sent.";
  if (/check constraint|violates/.test(msg)) return 'Check the title, text, link and audience.';
  return "That didn't work. Refresh and try again.";
}

// Mailing address (required in promotional email) ------------------------------------------------------

export async function getMailingAddress(): Promise<string> {
  const { data, error } = await client().from('app_settings').select('value').eq('key', 'mailing_address').maybeSingle();
  if (error) throw error;
  const v = (data as { value: unknown } | null)?.value;
  return typeof v === 'string' ? v : '';
}

export async function setMailingAddress(address: string, userId: string): Promise<void> {
  const { data, error } = await client()
    .from('app_settings')
    .update({ value: address.trim().slice(0, 300), updated_at: new Date().toISOString(), updated_by: userId })
    .eq('key', 'mailing_address')
    .select('key');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('not_allowed');
}

// Banners ----------------------------------------------------------------------------------------------

export interface Banner {
  id: string;
  message: string;
  link: string | null;
  startsAt: string;
  endsAt: string | null;
  active: boolean;
}

const toBanner = (r: Record<string, unknown>): Banner => ({
  id: String(r.id),
  message: String(r.message),
  link: (r.link as string | null) ?? null,
  startsAt: String(r.starts_at),
  endsAt: (r.ends_at as string | null) ?? null,
  active: r.active === true,
});

export async function listBanners(): Promise<Banner[]> {
  const { data, error } = await client().from('app_banners').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return ((data as Record<string, unknown>[]) ?? []).map(toBanner);
}

export async function createBanner(message: string, link: string | null, endsAt: Date | null): Promise<void> {
  const { error } = await client()
    .from('app_banners')
    .insert({ message: message.trim(), link: link?.trim() || null, ends_at: endsAt ? endsAt.toISOString() : null });
  if (error) throw error;
}

export async function setBannerActive(id: string, active: boolean): Promise<void> {
  const { error } = await client().from('app_banners').update({ active }).eq('id', id);
  if (error) throw error;
}

/** The newest banner that's on and current (members' view). */
export async function currentBanner(): Promise<Banner | null> {
  if (!supabase) return null;
  const now = new Date().toISOString();
  const { data } = await supabase
    .from('app_banners')
    .select('*')
    .eq('active', true)
    .lte('starts_at', now)
    .or(`ends_at.is.null,ends_at.gt.${now}`)
    .order('created_at', { ascending: false })
    .limit(1);
  const row = (data as Record<string, unknown>[] | null)?.[0];
  return row ? toBanner(row) : null;
}

// Notification log -------------------------------------------------------------------------------------

export interface LogEntry {
  id: number;
  createdAt: string;
  event: string;
  channel: 'push' | 'email';
  userId: string | null;
  ok: boolean;
  error: string | null;
  broadcastId: string | null;
}

export async function listNotificationLog(limit = 1000): Promise<LogEntry[]> {
  const { data, error } = await client().from('notification_log').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return ((data as Record<string, unknown>[]) ?? []).map((r) => ({
    id: Number(r.id),
    createdAt: String(r.created_at),
    event: String(r.event),
    channel: r.channel as LogEntry['channel'],
    userId: (r.user_id as string | null) ?? null,
    ok: r.ok === true,
    error: (r.error as string | null) ?? null,
    broadcastId: (r.broadcast_id as string | null) ?? null,
  }));
}
