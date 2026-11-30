// TeamIn `notify` edge function.
//
// Called only by database triggers (app.notify) with { event, payload }, where
// payload carries row ids and nothing else. Every request must carry the shared
// secret from Vault in `x-notify-secret`; the function reads the same secret
// through the service-role-only `notify_shared_secret` RPC. Sender, text and
// recipients are always re-read from the database, never taken from the
// request, and rows older than MAX_AGE_MS are ignored to limit replays.
// Message pushes skip anyone who has blocked the sender, muted the chat, or has it open.
// listing_expiring (from the hourly lifecycle job) reminds the seller 7 days before expiry.
// announcement / event_created / event_updated go to every group member but the author, including people who
// muted the group chat (that's the point of an announcement), still skipping blockers and push-off.
// Email fallback (docs/team-tools-design.md, feature 9): for those three events only, members push
// can't reach (no iOS token, or push off) get an email through Resend unless they turned email off.
// Needs the function secrets RESEND_API_KEY_TEAM_IN (or RESEND_API_KEY) and EMAIL_FROM; without them
// email is skipped.
//
// Deploy: supabase functions deploy notify   (or the Supabase MCP)
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Env (optional, email): RESEND_API_KEY_TEAM_IN or RESEND_API_KEY, EMAIL_FROM ("TeamIn <updates@example.com>"),
//   EMAIL_TIME_ZONE (default America/Chicago), APP_URL (web app origin for links),
//   MODERATION_EMAIL (moderator inbox for report alerts; default support@jointeamin.com)
// report_filed emails the moderator inbox (docs/moderation-design.md, section 3); report_resolved tells
// the reporter their report was reviewed (section 6), never what action was taken or against whom.

import { createClient } from 'npm:@supabase/supabase-js@2';

const MAX_AGE_MS = 5 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Event =
  | { event: 'message'; payload: { id: string } }
  | { event: 'group_join'; payload: { group_id: string; user_id: string } }
  | { event: 'wallet_redemption'; payload: { id: string } }
  | { event: 'listing_expiring'; payload: { id: string } }
  | { event: 'announcement'; payload: { id: string } }
  | { event: 'event_created'; payload: { id: string } }
  | { event: 'event_updated'; payload: { id: string } }
  | { event: 'report_filed'; payload: { kind: 'message' | 'content'; id: string } }
  | { event: 'report_resolved'; payload: { kind: 'message' | 'content'; id: string } }
  | { event: 'sanction'; payload: { id: string } }
  | { event: 'appeal_filed'; payload: { id: string } }
  | { event: 'appeal_resolved'; payload: { id: string } }
  | { event: 'broadcast'; payload: { id: string } }
  | { event: 'broadcast_test'; payload: { id: string; user_id: string } };

interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Extra headers (List-Unsubscribe on promotions). */
  headers?: Record<string, string>;
  /** Recipient, for the notification log only. */
  _user?: string;
}

interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: { url: string };
  sound?: 'default';
  /** Recipient, for the notification log only; removed before sending to Expo. */
  _user?: string;
}

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

let cachedSecret: string | null = null;

async function sharedSecret(): Promise<string | null> {
  if (cachedSecret) return cachedSecret;
  const { data, error } = await supabase.rpc('notify_shared_secret');
  if (error || typeof data !== 'string' || data.length < 32) return null;
  cachedSecret = data;
  return cachedSecret;
}

async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

function parseEvent(raw: unknown): Event | null {
  if (!raw || typeof raw !== 'object') return null;
  const { event, payload } = raw as { event?: unknown; payload?: Record<string, unknown> };
  if (!payload || typeof payload !== 'object') return null;
  const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
  if (
    (event === 'message' ||
      event === 'wallet_redemption' ||
      event === 'listing_expiring' ||
      event === 'announcement' ||
      event === 'event_created' ||
      event === 'event_updated' ||
      event === 'sanction' ||
      event === 'appeal_filed' ||
      event === 'appeal_resolved' ||
      event === 'broadcast') &&
    isId(payload.id)
  ) {
    return { event, payload: { id: payload.id } };
  }
  if (
    (event === 'report_filed' || event === 'report_resolved') &&
    (payload.kind === 'message' || payload.kind === 'content') &&
    isId(payload.id)
  ) {
    return { event, payload: { kind: payload.kind, id: payload.id } };
  }
  if (event === 'broadcast_test' && isId(payload.id) && isId(payload.user_id)) {
    return { event, payload: { id: payload.id, user_id: payload.user_id } };
  }
  if (event === 'group_join' && isId(payload.group_id) && isId(payload.user_id)) {
    return { event, payload: { group_id: payload.group_id, user_id: payload.user_id } };
  }
  return null;
}

const isFresh = (ts: string | null | undefined) => !!ts && Date.now() - new Date(ts).getTime() <= MAX_AGE_MS;

/** Expo tokens for these users, skipping web tokens and anyone who turned push off. */
async function tokensFor(userIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (userIds.length === 0) return map;
  const [{ data: tokens, error }, { data: optedOut }] = await Promise.all([
    supabase.from('push_tokens').select('user_id, token').in('user_id', userIds).neq('platform', 'web'),
    supabase.from('user_settings').select('user_id').in('user_id', userIds).eq('push_enabled', false),
  ]);
  if (error) throw error;
  const off = new Set(((optedOut as { user_id: string }[] | null) ?? []).map((r) => r.user_id));
  for (const row of tokens as { user_id: string; token: string }[]) {
    if (off.has(row.user_id)) continue;
    map.set(row.user_id, [...(map.get(row.user_id) ?? []), row.token]);
  }
  return map;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Group members other than the author, minus anyone who blocked the author. Mute is ignored. */
async function groupAudience(groupId: string, authorId: string): Promise<string[]> {
  const [{ data: members }, { data: blockers }] = await Promise.all([
    supabase.from('group_members').select('user_id').eq('group_id', groupId).neq('user_id', authorId),
    supabase.from('user_blocks').select('blocker_id').eq('blocked_id', authorId),
  ]);
  const blockedBy = new Set(((blockers as { blocker_id: string }[] | null) ?? []).map((b) => b.blocker_id));
  return ((members as { user_id: string }[] | null) ?? []).map((m) => m.user_id).filter((uid) => !blockedBy.has(uid));
}

/** Email addresses for members push can't reach who haven't turned email off. */
async function emailFallback(userIds: string[], tokens: Map<string, string[]>): Promise<string[]> {
  const unreached = userIds.filter((uid) => !tokens.has(uid));
  if (unreached.length === 0 || !resendKey() || !Deno.env.get('EMAIL_FROM')) return [];
  const { data: off } = await supabase.from('user_settings').select('user_id').in('user_id', unreached).eq('email_enabled', false);
  const optedOut = new Set(((off as { user_id: string }[] | null) ?? []).map((r) => r.user_id));
  const addresses: string[] = [];
  for (const uid of unreached.filter((u) => !optedOut.has(u)).slice(0, 200)) {
    const { data } = await supabase.auth.admin.getUserById(uid);
    const email = data?.user?.email;
    // Seed and test accounts use example.com, which never receives mail.
    if (email && !email.endsWith('@example.com')) addresses.push(email);
  }
  return addresses;
}

function emailFor(to: string, subject: string, heading: string, lines: string[], path: string): Email {
  const appUrl = Deno.env.get('APP_URL');
  const link = appUrl ? `${appUrl.replace(/\/$/, '')}${path}` : null;
  const footer =
    'You get these emails because push notifications are off for TeamIn. Turn emails off in TeamIn under Me > Email updates.';
  const text = [heading, '', ...lines, '', link ? `Open: ${link}` : 'Open TeamIn to see it.', '', footer].join('\n');
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111">
<h2 style="font-size:20px;margin:0 0 12px">${escapeHtml(heading)}</h2>
${lines.map((l) => `<p style="margin:0 0 12px;white-space:pre-wrap">${escapeHtml(l)}</p>`).join('\n')}
${link ? `<p><a href="${escapeHtml(link)}">Open in TeamIn</a></p>` : '<p>Open TeamIn to see it.</p>'}
<p style="color:#666;font-size:13px;margin-top:24px">${escapeHtml(footer)}</p></div>`;
  return { to, subject, text, html };
}

function formatWhen(iso: string): string {
  const timeZone = Deno.env.get('EMAIL_TIME_ZONE') || 'America/Chicago';
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}

interface Outgoing {
  push: PushMessage[];
  emails: Email[];
}

async function buildGroupNotice(input: Event): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [] };

  if (input.event === 'announcement') {
    const { data: row } = await supabase.from('announcements').select('group_id, author_id, body, created_at').eq('id', input.payload.id).maybeSingle();
    const a = row as { group_id: string; author_id: string; body: string; created_at: string } | null;
    if (!a || !isFresh(a.created_at)) return none;
    const [{ data: group }, { data: author }, recipients] = await Promise.all([
      supabase.from('groups').select('name').eq('id', a.group_id).single(),
      supabase.from('profiles').select('display_name').eq('id', a.author_id).single(),
      groupAudience(a.group_id, a.author_id),
    ]);
    const groupName = (group as { name: string } | null)?.name ?? 'Your group';
    const authorName = (author as { display_name: string } | null)?.display_name ?? 'A manager';
    const tokens = await tokensFor(recipients);
    const path = `/groups/${a.group_id}`;
    const push = recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({ to, _user: uid, title: `Announcement · ${groupName}`, body: clip(a.body, 160), data: { url: path }, sound: 'default' as const })),
    );
    const emails = (await emailFallback(recipients, tokens)).map((to) =>
      emailFor(to, `Announcement from ${clip(groupName, 60)}`, `${groupName}: announcement`, [a.body, `From ${authorName}`], path),
    );
    return { push, emails };
  }

  if (input.event === 'event_created') {
    const { data: row } = await supabase
      .from('events')
      .select('group_id, created_by, title, kind, starts_at, location_name, series_id, created_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const e = row as {
      group_id: string;
      created_by: string;
      title: string;
      kind: string;
      starts_at: string;
      location_name: string;
      series_id: string | null;
      created_at: string;
    } | null;
    if (!e || !isFresh(e.created_at)) return none;
    const [{ data: group }, recipients, series] = await Promise.all([
      supabase.from('groups').select('name').eq('id', e.group_id).single(),
      groupAudience(e.group_id, e.created_by),
      e.series_id ? supabase.from('events').select('id', { count: 'exact', head: true }).eq('series_id', e.series_id) : Promise.resolve({ count: 1 }),
    ]);
    const count = series.count ?? 1;
    const groupName = (group as { name: string } | null)?.name ?? 'Your group';
    const tokens = await tokensFor(recipients);
    const path = `/events/${input.payload.id}`;
    const push = recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({
        to,
        _user: uid,
        title: `New ${e.kind} · ${groupName}`,
        body: `${clip(e.title, 80)}${count > 1 ? ` · ${count} dates` : ''}`,
        data: { url: path },
      })),
    );
    const when = `${formatWhen(e.starts_at)} at ${e.location_name}`;
    const emails = (await emailFallback(recipients, tokens)).map((to) =>
      emailFor(
        to,
        `New ${e.kind} in ${clip(groupName, 60)}: ${clip(e.title, 60)}`,
        e.title,
        [`${groupName} added a ${e.kind}.`, count > 1 ? `${when}. First of ${count} dates.` : when],
        path,
      ),
    );
    return { push, emails };
  }

  if (input.event === 'event_updated') {
    // update_event() only sends this when the time or the place changed.
    const { data: row } = await supabase
      .from('events')
      .select('group_id, updated_by, title, kind, starts_at, location_name, updated_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const e = row as {
      group_id: string;
      updated_by: string | null;
      title: string;
      kind: string;
      starts_at: string;
      location_name: string;
      updated_at: string | null;
    } | null;
    if (!e || !e.updated_by || !isFresh(e.updated_at) || new Date(e.starts_at).getTime() < Date.now() - 3_600_000) return none;
    const [{ data: group }, recipients] = await Promise.all([
      supabase.from('groups').select('name').eq('id', e.group_id).single(),
      groupAudience(e.group_id, e.updated_by),
    ]);
    const groupName = (group as { name: string } | null)?.name ?? 'Your group';
    const tokens = await tokensFor(recipients);
    const path = `/events/${input.payload.id}`;
    const push = recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({
        to,
        _user: uid,
        title: `Changed: ${clip(e.title, 60)}`,
        body: `New time or place · ${groupName}. Tap for details.`,
        data: { url: path },
        sound: 'default' as const,
      })),
    );
    const emails = (await emailFallback(recipients, tokens)).map((to) =>
      emailFor(
        to,
        `Changed: ${clip(e.title, 60)} (${clip(groupName, 40)})`,
        `${e.title} has changed`,
        [`${groupName} updated this ${e.kind}.`, `Now: ${formatWhen(e.starts_at)} at ${e.location_name}`],
        path,
      ),
    );
    return { push, emails };
  }

  return none;
}

// --- Moderation ------------------------------------------------------------------------------------

const CATEGORY_LABEL: Record<string, string> = {
  child_safety: 'Safety concern involving a minor',
  spam: 'Spam',
  scam: 'Scam or fraud',
  harassment: 'Harassment or bullying',
  hate: 'Hate speech',
  sexual: 'Sexual content',
  violence: 'Violence or threats',
  prohibited_item: 'Prohibited item',
  impersonation: 'Impersonation',
  other: 'Something else',
};

const TARGET_LABEL: Record<string, string> = {
  message: 'a chat message',
  listing: 'a listing',
  user: 'a member',
  group: 'a group',
  event: 'an event',
  announcement: 'an announcement',
  group_file: 'a group file',
};

interface ReportRow {
  reporter_id: string;
  category: string;
  reason: string;
  status: 'open' | 'actioned' | 'dismissed';
  created_at: string;
  resolved_at: string | null;
  target_type?: string;
}

async function readReport(kind: 'message' | 'content', id: string): Promise<(ReportRow & { target: string }) | null> {
  const base = 'reporter_id, category, reason, status, created_at, resolved_at';
  const { data } =
    kind === 'message'
      ? await supabase.from('message_reports').select(base).eq('id', id).maybeSingle()
      : await supabase.from('content_reports').select(`${base}, target_type`).eq('id', id).maybeSingle();
  if (!data) return null;
  const row = data as unknown as ReportRow;
  return { ...row, target: kind === 'message' ? 'message' : (row.target_type ?? 'user') };
}

/** One email to the moderator inbox: category, what was reported and the details. No reporter identity. */
async function buildReportAlert(input: Extract<Event, { event: 'report_filed' }>): Promise<Email[]> {
  const report = await readReport(input.payload.kind, input.payload.id);
  if (!report || !isFresh(report.created_at)) return [];
  const to = Deno.env.get('MODERATION_EMAIL') || 'support@jointeamin.com';
  const category = CATEGORY_LABEL[report.category] ?? 'Something else';
  const target = TARGET_LABEL[report.target] ?? 'content';
  const appUrl = Deno.env.get('APP_URL');
  const link = appUrl ? `${appUrl.replace(/\/$/, '')}/admin/reports` : null;
  // Child-safety reports are due in 2 hours (admin_safety_queue) and say so up front.
  const urgent = report.category === 'child_safety';
  const heading = `${urgent ? 'URGENT: ' : ''}New report: ${category}`;
  const lines = [`A member reported ${target}.`, `Details: ${clip(report.reason, 500)}`, urgent ? 'Please review it within 2 hours.' : 'Please review it within 24 hours.'];
  const text = [heading, '', ...lines, '', link ? `Review: ${link}` : 'Review it in the admin dashboard.'].join('\n');
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111">
<h2 style="font-size:20px;margin:0 0 12px">${escapeHtml(heading)}</h2>
${lines.map((l) => `<p style="margin:0 0 12px;white-space:pre-wrap">${escapeHtml(l)}</p>`).join('\n')}
${link ? `<p><a href="${escapeHtml(link)}">Open the report queue</a></p>` : '<p>Review it in the admin dashboard.</p>'}</div>`;
  return [{ to, subject: `${urgent ? 'URGENT ' : ''}TeamIn report: ${category} (${target})`, text, html }];
}

/** Push, or email if push can't reach them, to the reporter. Says only that it was reviewed. */
async function buildReportFeedback(input: Extract<Event, { event: 'report_resolved' }>): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [] };
  const report = await readReport(input.payload.kind, input.payload.id);
  if (!report || report.status === 'open' || !isFresh(report.resolved_at)) return none;
  const title = 'Thanks for your report';
  const body =
    report.status === 'actioned' ? 'We reviewed it and took action.' : "We reviewed it and didn't find a violation of our Community Guidelines.";
  const tokens = await tokensFor([report.reporter_id]);
  const push: PushMessage[] = (tokens.get(report.reporter_id) ?? []).map((to) => ({
    to,
    _user: report.reporter_id,
    title,
    body,
    data: { url: '/settings/privacy' },
    sound: 'default',
  }));
  const addresses = await emailFallback([report.reporter_id], tokens);
  const emails = addresses.map((to) => emailFor(to, title, title, [body, 'Thank you for helping keep TeamIn safe.'], '/settings/privacy'));
  return { push, emails };
}

// --- Sanctions and appeals (docs/safety-center-design.md) -------------------------------------------

/** Push, or email if push can't reach them, to one person. */
async function toPerson(userId: string, title: string, body: string, lines: string[], path: string): Promise<Outgoing> {
  const tokens = await tokensFor([userId]);
  const push: PushMessage[] = (tokens.get(userId) ?? []).map((to) => ({ to, _user: userId, title, body, data: { url: path }, sound: 'default' }));
  const emails = (await emailFallback([userId], tokens)).map((to) => emailFor(to, title, title, lines, path));
  return { push, emails };
}

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: Deno.env.get('EMAIL_TIME_ZONE') || 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

/** Tells someone their account was suspended or banned, with the message staff chose (never a report quote). */
async function buildSanctionNotice(userId: string): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [] };
  const { data } = await supabase.from('profiles').select('banned_at, suspended_until, suspended_at, sanction_message').eq('id', userId).maybeSingle();
  const p = data as { banned_at: string | null; suspended_until: string | null; suspended_at: string | null; sanction_message: string | null } | null;
  if (!p) return none;
  const banned = !!p.banned_at && isFresh(p.banned_at);
  const suspended = !banned && !!p.suspended_until && !!p.suspended_at && isFresh(p.suspended_at);
  if (!banned && !suspended) return none;
  const title = banned ? 'Your TeamIn account was banned' : 'Your TeamIn account is suspended';
  const what = banned ? 'You can no longer post on TeamIn.' : `You can't post until ${formatDate(p.suspended_until!)}.`;
  const reason = p.sanction_message ? `Reason: ${p.sanction_message}` : 'It broke our Community Guidelines.';
  return toPerson(userId, title, `${what} You can appeal from Me.`, [what, reason, 'If you think this is a mistake, you can appeal once from the Me tab.'], '/me');
}

/** Emails the moderation inbox about a new appeal. The appeal text is the person's own words about their own account. */
async function buildAppealAlert(appealId: string): Promise<Email[]> {
  const { data } = await supabase.from('moderation_appeals').select('sanction_kind, message, created_at').eq('id', appealId).maybeSingle();
  const a = data as { sanction_kind: string; message: string; created_at: string } | null;
  if (!a || !isFresh(a.created_at)) return [];
  const to = Deno.env.get('MODERATION_EMAIL') || 'support@jointeamin.com';
  const appUrl = Deno.env.get('APP_URL');
  const link = appUrl ? `${appUrl.replace(/\/$/, '')}/admin/appeals` : null;
  const heading = `New appeal against a ${a.sanction_kind}`;
  const lines = [`Appeal: ${clip(a.message, 1000)}`, 'Please review it within 24 hours.'];
  const text = [heading, '', ...lines, '', link ? `Review: ${link}` : 'Review it in the admin dashboard.'].join('\n');
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111">
<h2 style="font-size:20px;margin:0 0 12px">${escapeHtml(heading)}</h2>
${lines.map((l) => `<p style="margin:0 0 12px;white-space:pre-wrap">${escapeHtml(l)}</p>`).join('\n')}
${link ? `<p><a href="${escapeHtml(link)}">Open appeals</a></p>` : '<p>Review it in the admin dashboard.</p>'}</div>`;
  return [{ to, subject: `TeamIn appeal (${a.sanction_kind})`, text, html }];
}

/** Tells the person how their appeal was decided, with the moderator's response. */
async function buildAppealDecision(appealId: string): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [] };
  const { data } = await supabase.from('moderation_appeals').select('user_id, status, response, resolved_at').eq('id', appealId).maybeSingle();
  const a = data as { user_id: string; status: string; response: string | null; resolved_at: string | null } | null;
  if (!a || a.status === 'open' || !isFresh(a.resolved_at)) return none;
  const overturned = a.status === 'overturned';
  const title = overturned ? 'Your appeal was accepted' : 'Your appeal was reviewed';
  const body = overturned ? 'Your account is back to normal.' : 'The decision stays in place.';
  const lines = [body, ...(a.response ? [`From the moderator: ${a.response}`] : [])];
  return toPerson(a.user_id, title, body, lines, '/me');
}

/** The Resend key. This project stores it as RESEND_API_KEY_TEAM_IN; the generic name also works. */
function resendKey(): string | undefined {
  return Deno.env.get('RESEND_API_KEY_TEAM_IN') || Deno.env.get('RESEND_API_KEY') || undefined;
}

// --- Sending with a delivery log (docs/messages-design.md) -------------------------------------------

interface LogRow {
  event: string;
  channel: 'push' | 'email';
  user_id: string | null;
  ok: boolean;
  error: string | null;
  broadcast_id: string | null;
}

async function writeLog(rows: LogRow[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await supabase.from('notification_log').insert(rows);
  if (error) console.error('notification_log insert failed', error.message);
}

/** Sends emails through Resend in batches of 100 (one recipient each) and logs each one. Returns how many went out. */
async function sendEmails(emails: Email[], event = 'email', broadcastId: string | null = null): Promise<number> {
  const key = resendKey();
  const from = Deno.env.get('EMAIL_FROM');
  if (!key || !from || emails.length === 0) return 0;
  let sent = 0;
  for (let i = 0; i < emails.length; i += 100) {
    const batch = emails.slice(i, i + 100);
    const chunk = batch.map((m) => ({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html, ...(m.headers ? { headers: m.headers } : {}) }));
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(chunk),
    });
    const error = res.ok ? null : `resend ${res.status}`;
    if (!res.ok) console.error('resend error', res.status, (await res.text()).slice(0, 300));
    else sent += batch.length;
    await writeLog(batch.map((m) => ({ event, channel: 'email', user_id: m._user ?? null, ok: res.ok, error, broadcast_id: broadcastId })));
  }
  return sent;
}

/** Sends pushes through Expo in batches of 100 and logs each ticket. Returns sent and failed counts. */
async function sendPush(
  messages: PushMessage[],
  event: string,
  broadcastId: string | null = null,
  shouldStop?: () => Promise<boolean>,
): Promise<{ sent: number; failed: number; stopped: boolean }> {
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < messages.length; i += 100) {
    if (shouldStop && (await shouldStop())) return { sent, failed, stopped: true };
    const batch = messages.slice(i, i + 100);
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(batch.map(({ _user: _ignored, ...m }) => m)),
    });
    let tickets: { status?: string; message?: string }[] = [];
    if (res.ok) {
      tickets = ((await res.json().catch(() => ({}))) as { data?: { status?: string; message?: string }[] }).data ?? [];
    } else {
      console.error('expo push error', res.status, (await res.text()).slice(0, 300));
    }
    const rows: LogRow[] = batch.map((m, idx) => {
      const t = tickets[idx];
      const ok = res.ok && t?.status === 'ok';
      return { event, channel: 'push', user_id: m._user ?? null, ok, error: ok ? null : (t?.message ?? `expo ${res.status}`).slice(0, 200), broadcast_id: broadcastId };
    });
    sent += rows.filter((r) => r.ok).length;
    failed += rows.filter((r) => !r.ok).length;
    await writeLog(rows);
  }
  return { sent, failed, stopped: false };
}

// --- Broadcasts -------------------------------------------------------------------------------------

interface BroadcastRow {
  id: string;
  kind: 'announcement' | 'promotion';
  channels: 'push' | 'email' | 'push_email';
  title: string;
  body: string;
  link: string | null;
}

interface Recipient {
  user_id: string;
  email: string | null;
  has_device: boolean;
  wants_push: boolean;
  wants_email: boolean;
}

const b64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** `<user id>.<HMAC>` for the one-click unsubscribe link (checked by the unsubscribe function). */
async function unsubscribeToken(userId: string): Promise<string | null> {
  const secret = await sharedSecret();
  if (!secret) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`unsubscribe:${userId}`));
  return `${userId}.${b64url(sig)}`;
}

function unsubscribeUrl(token: string): string {
  const appUrl = Deno.env.get('APP_URL');
  return appUrl ? `${appUrl.replace(/\/$/, '')}/unsubscribe/${token}` : `${Deno.env.get('SUPABASE_URL')}/functions/v1/unsubscribe?t=${encodeURIComponent(token)}`;
}

async function mailingAddress(): Promise<string | null> {
  const { data } = await supabase.from('app_settings').select('value').eq('key', 'mailing_address').maybeSingle();
  const v = (data as { value: unknown } | null)?.value;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

async function broadcastEmail(b: BroadcastRow, to: string, userId: string, address: string | null, test: boolean): Promise<Email | null> {
  const appUrl = Deno.env.get('APP_URL');
  const link = appUrl ? `${appUrl.replace(/\/$/, '')}${b.link ?? '/'}` : null;
  const subject = `${test ? '[Test] ' : ''}${b.title}`;
  let footer: string;
  let headers: Record<string, string> | undefined;
  if (b.kind === 'promotion') {
    if (!address) return null;
    const token = await unsubscribeToken(userId);
    if (!token) return null;
    const unsub = unsubscribeUrl(token);
    headers = { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
    footer = `You're getting this because you turned on Offers and news in TeamIn. Unsubscribe: ${unsub}\nTeamIn · ${address}`;
  } else {
    footer = 'This is a service announcement about your TeamIn account.';
  }
  const text = [b.title, '', b.body, '', link ? `Open: ${link}` : '', '', footer].join('\n');
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#111">
<h2 style="font-size:20px;margin:0 0 12px">${escapeHtml(b.title)}</h2>
<p style="margin:0 0 12px;white-space:pre-wrap">${escapeHtml(b.body)}</p>
${link ? `<p><a href="${escapeHtml(link)}">Open in TeamIn</a></p>` : ''}
<p style="color:#666;font-size:13px;margin-top:24px;white-space:pre-wrap">${escapeHtml(footer)}</p></div>`;
  return { to, subject, text, html, headers, _user: userId };
}

async function iosTokens(userIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  for (let i = 0; i < userIds.length; i += 500) {
    const { data } = await supabase.from('push_tokens').select('user_id, token').in('user_id', userIds.slice(i, i + 500)).eq('platform', 'ios');
    for (const r of (data as { user_id: string; token: string }[] | null) ?? []) map.set(r.user_id, [...(map.get(r.user_id) ?? []), r.token]);
  }
  return map;
}

/** Claims and sends a queued broadcast. Push first, then email; stops between batches if cancelled. */
async function runBroadcast(id: string): Promise<{ sent: number; emailed: number }> {
  const { data: claimed } = await supabase.rpc('broadcast_claim', { p_id: id });
  const b = (claimed as BroadcastRow[] | null)?.[0];
  if (!b) return { sent: 0, emailed: 0 };
  const cancelled = async () => {
    const { data } = await supabase.from('broadcasts').select('status').eq('id', id).maybeSingle();
    return (data as { status: string } | null)?.status === 'cancelled';
  };
  let push = { sent: 0, failed: 0, stopped: false };
  let emailSent = 0;
  let emailFailed = 0;
  let recipients = 0;
  let error: string | null = null;
  try {
    const { data, error: rErr } = await supabase.rpc('broadcast_recipients_service', { p_id: id });
    if (rErr) throw rErr;
    const people = (data as Recipient[] | null) ?? [];
    recipients = people.length;
    const pushPeople = b.channels === 'email' ? [] : people.filter((p) => p.has_device && p.wants_push);
    const pushed = new Set(pushPeople.map((p) => p.user_id));
    const tokens = await iosTokens([...pushed]);
    const url = b.link ?? '/';
    const messages: PushMessage[] = pushPeople.flatMap((p) =>
      (tokens.get(p.user_id) ?? []).map((to) => ({ to, _user: p.user_id, title: b.title, body: clip(b.body, 178), data: { url }, sound: 'default' as const })),
    );
    push = await sendPush(messages, `broadcast_${b.kind}`, id, cancelled);

    if (!push.stopped && b.channels !== 'push') {
      // 'email': everyone who takes email. 'push_email': email only those push couldn't reach.
      const emailPeople = people.filter((p) => p.email && p.wants_email && (b.channels === 'email' || !pushed.has(p.user_id)));
      const address = b.kind === 'promotion' ? await mailingAddress() : null;
      for (let i = 0; i < emailPeople.length; i += 100) {
        if (await cancelled()) break;
        const emails = (await Promise.all(emailPeople.slice(i, i + 100).map((p) => broadcastEmail(b, p.email!, p.user_id, address, false)))).filter(
          (e): e is Email => e !== null,
        );
        const sent = await sendEmails(emails, `broadcast_${b.kind}`, id);
        emailSent += sent;
        emailFailed += emails.length - sent;
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    console.error('broadcast failed', id, error);
  }
  await supabase.rpc('broadcast_finish', {
    p_id: id,
    p_recipients: recipients,
    p_push_sent: push.sent,
    p_push_failed: push.failed,
    p_email_sent: emailSent,
    p_email_failed: emailFailed,
    p_error: error,
  });
  return { sent: push.sent, emailed: emailSent };
}

/** Sends a broadcast only to the admin who asked, marked as a test, on its channels. */
async function runBroadcastTest(id: string, userId: string): Promise<{ sent: number; emailed: number }> {
  const { data } = await supabase.from('broadcasts').select('id, kind, channels, title, body, link').eq('id', id).maybeSingle();
  const b = data as BroadcastRow | null;
  if (!b) return { sent: 0, emailed: 0 };
  // Only admins can queue a test (admin_test_broadcast), and only to themselves; double-check the role here too.
  const { data: me } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
  if ((me as { role: string } | null)?.role !== 'admin') return { sent: 0, emailed: 0 };
  let sent = 0;
  let emailed = 0;
  if (b.channels !== 'email') {
    const tokens = await iosTokens([userId]);
    const messages = (tokens.get(userId) ?? []).map((to) => ({ to, _user: userId, title: `[Test] ${b.title}`, body: clip(b.body, 178), data: { url: b.link ?? '/' }, sound: 'default' as const }));
    sent = (await sendPush(messages, 'broadcast_test')).sent;
  }
  if (b.channels !== 'push') {
    const { data: u } = await supabase.auth.admin.getUserById(userId);
    const email = u?.user?.email;
    if (email) {
      const msg = await broadcastEmail(b, email, userId, b.kind === 'promotion' ? await mailingAddress() : null, true);
      if (msg) emailed = await sendEmails([msg], 'broadcast_test');
    }
  }
  return { sent, emailed };
}

async function buildMessages(input: Event): Promise<PushMessage[]> {
  if (input.event === 'message') {
    const { data: msg } = await supabase
      .from('messages')
      .select('conversation_id, sender_id, body, created_at, deleted_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const m = msg as { conversation_id: string; sender_id: string; body: string; created_at: string; deleted_at: string | null } | null;
    if (!m || m.deleted_at || !isFresh(m.created_at)) return [];
    const [{ data: members }, { data: sender }, { data: convo }, { data: blockers }] = await Promise.all([
      supabase.from('conversation_members').select('user_id, viewing_until, muted').eq('conversation_id', m.conversation_id).neq('user_id', m.sender_id),
      supabase.from('profiles').select('display_name').eq('id', m.sender_id).single(),
      supabase.from('conversations').select('type, group_id, groups(name)').eq('id', m.conversation_id).single(),
      supabase.from('user_blocks').select('blocker_id').eq('blocked_id', m.sender_id),
    ]);
    // People who blocked the sender get no push for their messages.
    const blockedBy = new Set(((blockers as { blocker_id: string }[] | null) ?? []).map((b) => b.blocker_id));
    // Nor do members who muted the chat or have it on screen right now (viewing heartbeat).
    const now = Date.now();
    const recipients = ((members as { user_id: string; viewing_until: string | null; muted: boolean }[] | null) ?? [])
      .filter((r) => !r.muted && (!r.viewing_until || new Date(r.viewing_until).getTime() <= now))
      .map((r) => r.user_id)
      .filter((uid) => !blockedBy.has(uid));
    const senderName = (sender as { display_name: string } | null)?.display_name ?? 'Someone';
    const groupName = (convo as { groups?: { name: string } | null } | null)?.groups?.name;
    const title = groupName ? `${senderName} in ${groupName}` : senderName;
    const body = m.body.length > 140 ? `${m.body.slice(0, 139)}…` : m.body;
    const tokens = await tokensFor(recipients);
    return recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({ to, _user: uid, title, body, data: { url: `/conversations/${m.conversation_id}` }, sound: 'default' as const })),
    );
  }

  if (input.event === 'group_join') {
    const { group_id, user_id } = input.payload;
    const { data: row } = await supabase
      .from('group_members')
      .select('role, joined_at')
      .eq('group_id', group_id)
      .eq('user_id', user_id)
      .maybeSingle();
    const r = row as { role: string; joined_at: string } | null;
    if (!r || r.role !== 'member' || !isFresh(r.joined_at)) return [];
    const [{ data: admins }, { data: joiner }, { data: group }] = await Promise.all([
      supabase.from('group_members').select('user_id').eq('group_id', group_id).eq('role', 'admin').neq('user_id', user_id),
      supabase.from('profiles').select('display_name').eq('id', user_id).single(),
      supabase.from('groups').select('name').eq('id', group_id).single(),
    ]);
    const recipients = (admins as { user_id: string }[] | null)?.map((a) => a.user_id) ?? [];
    const tokens = await tokensFor(recipients);
    const body = `${(joiner as { display_name: string } | null)?.display_name ?? 'Someone'} joined ${(group as { name: string } | null)?.name ?? 'your group'}`;
    return recipients.flatMap((uid) => (tokens.get(uid) ?? []).map((to) => ({ to, _user: uid, title: 'New member', body, data: { url: `/groups/${group_id}` } })));
  }

  if (input.event === 'wallet_redemption') {
    const { data: row } = await supabase
      .from('wallet_redemptions')
      .select('code_id, user_id, redeemed_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const r = row as { code_id: string; user_id: string; redeemed_at: string } | null;
    if (!r || !isFresh(r.redeemed_at)) return [];
    const [{ data: code }, tokens] = await Promise.all([
      supabase.from('promo_codes').select('title, discount_text').eq('id', r.code_id).single(),
      tokensFor([r.user_id]),
    ]);
    const c = code as { title: string; discount_text: string } | null;
    return (tokens.get(r.user_id) ?? []).map((to) => ({
      to,
      _user: r.user_id,
      title: 'Code redeemed',
      body: `${c?.title ?? 'Your code'} (${c?.discount_text ?? ''}) is in your wallet.`,
      data: { url: '/wallet' },
    }));
  }

  if (input.event === 'listing_expiring') {
    const { data: row } = await supabase
      .from('listings')
      .select('seller_id, title, status, expires_at, expiry_reminded_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const l = row as { seller_id: string; title: string; status: string; expires_at: string; expiry_reminded_at: string | null } | null;
    if (!l || (l.status !== 'active' && l.status !== 'pending') || !isFresh(l.expiry_reminded_at)) return [];
    const days = Math.max(1, Math.ceil((new Date(l.expires_at).getTime() - Date.now()) / 86_400_000));
    const title = l.title.length > 60 ? `${l.title.slice(0, 59)}…` : l.title;
    const tokens = await tokensFor([l.seller_id]);
    return (tokens.get(l.seller_id) ?? []).map((to) => ({
      to,
      _user: l.seller_id,
      title: 'Still selling?',
      body: `${title} expires in ${days} day${days === 1 ? '' : 's'}. Renew it or mark it sold.`,
      data: { url: `/listings/${input.payload.id}` },
    }));
  }

  return [];
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const expected = await sharedSecret();
  const given = req.headers.get('x-notify-secret') ?? '';
  if (!expected || !(await timingSafeEqual(given, expected))) {
    return new Response('Unauthorized', { status: 401 });
  }

  let input: Event | null;
  try {
    input = parseEvent(await req.json());
  } catch {
    input = null;
  }
  if (!input) return new Response('Bad request', { status: 400 });

  try {
    let messages: PushMessage[];
    let emailed = 0;
    if (input.event === 'broadcast') return Response.json(await runBroadcast(input.payload.id));
    if (input.event === 'broadcast_test') return Response.json(await runBroadcastTest(input.payload.id, input.payload.user_id));
    if (input.event === 'report_filed') {
      return Response.json({ sent: 0, emailed: await sendEmails(await buildReportAlert(input), 'report_filed') });
    }
    if (input.event === 'appeal_filed') {
      return Response.json({ sent: 0, emailed: await sendEmails(await buildAppealAlert(input.payload.id), 'appeal_filed') });
    }
    if (input.event === 'sanction' || input.event === 'appeal_resolved') {
      const out = input.event === 'sanction' ? await buildSanctionNotice(input.payload.id) : await buildAppealDecision(input.payload.id);
      messages = out.push;
      emailed = await sendEmails(out.emails, input.event);
    } else if (input.event === 'report_resolved') {
      const out = await buildReportFeedback(input);
      messages = out.push;
      emailed = await sendEmails(out.emails, input.event);
    } else if (input.event === 'announcement' || input.event === 'event_created' || input.event === 'event_updated') {
      const out = await buildGroupNotice(input);
      messages = out.push;
      emailed = await sendEmails(out.emails, input.event);
    } else {
      messages = await buildMessages(input);
    }
    if (messages.length === 0) return Response.json({ sent: 0, emailed });
    const { sent } = await sendPush(messages, input.event);
    return Response.json({ sent, emailed });
  } catch (e) {
    console.error('notify failed', e);
    return new Response('Internal error', { status: 500 });
  }
});
