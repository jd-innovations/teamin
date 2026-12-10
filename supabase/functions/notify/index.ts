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
// Announcements posted with email_all ("Email everyone") are emailed to every recipient who allows email, push or not:
// one email per person, from TeamIn with no reply address, so nobody's address is shared.
//
// Deploy: supabase functions deploy notify   (or the Supabase MCP)
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Env (optional, email): RESEND_API_KEY_TEAM_IN or RESEND_API_KEY, EMAIL_FROM ("TeamIn <updates@example.com>"),
//   EMAIL_TIME_ZONE (default America/Chicago), APP_URL (web app origin for links),
//   MODERATION_EMAIL (moderator inbox for report alerts; default support@jointeamin.com)
// report_filed emails the moderator inbox (docs/moderation-design.md, section 3); report_resolved tells
// the reporter their report was reviewed (section 6), never what action was taken or against whom.
// docs/notifications-design.md: categories (user_settings.notify_messages / notify_team / notify_marketplace) filter
// push and email alike; safety, account and service notices ignore them. Every email uses the layout in email.ts.
// event_cancelled is built from an event_cancellations row (the events are gone). Message pushes carry the unread
// count as the app icon badge.
// event_remind (docs/remind-design.md): an organizer, or the team's automatic reminder (no sender), asked the people who
// haven't answered an upcoming event. Sent to the event_reminder_recipients rows that still haven't answered and are
// still members, minus blockers; Team category.
// join_request / join_approved / join_declined (docs/join-requests-design.md): a request to join a team that approves
// members goes to its admins (minus anyone who blocked the requester); approval tells the person; decline is Activity only.
// Admin switches (docs/notification-controls-design.md): notification_switches pauses a type's push or email, or all of
// them ('all'). Checked in sendPush / sendEmails after everyone's own settings; paused sends are logged as 'paused' and
// not sent. Safety notices (ALWAYS_ON) and broadcast tests ignore the switches. The log keeps each notice's title and
// text, except chat messages, which keep only who wrote.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { FOOTERS, renderEmail, type EmailButton } from './email.ts';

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
  | { event: 'event_cancelled'; payload: { id: string } }
  | { event: 'event_remind'; payload: { id: string } }
  | { event: 'join_request'; payload: { id: string } }
  | { event: 'join_approved'; payload: { id: string } }
  | { event: 'join_declined'; payload: { id: string } }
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
  /** What the log keeps as the text; null keeps none. Defaults to nothing. */
  _logBody?: string | null;
}

interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: { url: string };
  sound?: 'default';
  /** App icon badge (unread messages). */
  badge?: number;
  /** iOS action buttons: 'event_answer' shows Going / Can't go (registered by the app, lib/notificationActions). */
  categoryId?: 'event_answer';
  /** Recipient, for the notification log only; removed before sending to Expo. */
  _user?: string;
  /** Log-only title and text; undefined uses the push's own. Removed before sending. */
  _logTitle?: string;
  _logBody?: string | null;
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
      event === 'event_cancelled' ||
      event === 'event_remind' ||
      event === 'join_request' ||
      event === 'join_approved' ||
      event === 'join_declined' ||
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

/** What a notice is about. Each has a switch in Me > Notifications that covers push and email; null = always sent. */
type Category = 'messages' | 'team' | 'marketplace' | null;
const CATEGORY_COLUMN = { messages: 'notify_messages', team: 'notify_team', marketplace: 'notify_marketplace' } as const;

/** People who turned this category off. */
async function categoryOff(userIds: string[], category: Category): Promise<Set<string>> {
  if (!category || userIds.length === 0) return new Set();
  const { data } = await supabase.from('user_settings').select('user_id').in('user_id', userIds).eq(CATEGORY_COLUMN[category], false);
  return new Set(((data as { user_id: string }[] | null) ?? []).map((r) => r.user_id));
}

/** Drops people who turned this category off. */
async function wanting(userIds: string[], category: Category): Promise<string[]> {
  const off = await categoryOff(userIds, category);
  return userIds.filter((u) => !off.has(u));
}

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

/** Who each fallback address belongs to, so the log can name the person. An address belongs to one account. */
const emailOwner = new Map<string, string>();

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
    if (email && !email.endsWith('@example.com')) {
      addresses.push(email);
      emailOwner.set(email, uid);
    }
  }
  return addresses;
}

/** Email addresses for everyone here who hasn't turned email off, push or not (announcements sent with "Email everyone"). */
async function emailEveryone(userIds: string[]): Promise<string[]> {
  if (userIds.length === 0 || !resendKey() || !Deno.env.get('EMAIL_FROM')) return [];
  const { data: off } = await supabase.from('user_settings').select('user_id').in('user_id', userIds).eq('email_enabled', false);
  const optedOut = new Set(((off as { user_id: string }[] | null) ?? []).map((r) => r.user_id));
  const wanted = userIds.filter((u) => !optedOut.has(u)).slice(0, 500);
  const addresses: string[] = [];
  for (let i = 0; i < wanted.length; i += 10) {
    const found = await Promise.all(wanted.slice(i, i + 10).map((uid) => supabase.auth.admin.getUserById(uid)));
    for (const { data } of found) {
      const email = data?.user?.email;
      if (email && !email.endsWith('@example.com')) {
        addresses.push(email);
        emailOwner.set(email, data.user!.id);
      }
    }
  }
  return addresses;
}

/** One line for a subject: no line breaks, clipped. */
const oneLine = (s: string, n: number) => clip(s.replace(/[\r\n]+/g, ' ').trim(), n);

/** The web app origin for links and the hosted logo. */
function appOrigin(): string {
  return (Deno.env.get('APP_URL') || 'https://jointeamin.com').replace(/\/$/, '');
}

/** One email in the shared layout. `path` is an in-app path for the button; footer picks the small print. */
function composeEmail(
  to: string,
  subject: string,
  heading: string,
  lines: string[],
  opts: {
    path?: string | null;
    button?: string;
    footer: string;
    footerLink?: EmailButton | null;
    headers?: Record<string, string>;
    user?: string;
    /** false: the log keeps only the subject (staff alerts quoting reports or appeals). */
    logBody?: boolean;
  },
): Email {
  const button = opts.path ? { label: opts.button ?? 'Open in TeamIn', url: `${appOrigin()}${opts.path}` } : null;
  const { html, text } = renderEmail({ heading, lines, button, footer: opts.footer, footerLink: opts.footerLink, logoUrl: `${appOrigin()}/brand/teamin-email-badge.png` });
  return { to, subject, text, html, headers: opts.headers, _user: opts.user, _logBody: opts.logBody === false ? null : lines.join(' ') };
}

/** A member notice sent because push couldn't reach them. */
function emailFor(to: string, subject: string, heading: string, lines: string[], path: string): Email {
  return composeEmail(to, subject, heading, lines, { path, footer: FOOTERS.member });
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

/** "Thu 6:00 PM CST": short enough for a push. */
function formatShortWhen(iso: string): string {
  const timeZone = Deno.env.get('EMAIL_TIME_ZONE') || 'America/Chicago';
  return new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
}

/** A row for the person's Activity list (docs/activity-design.md). Written for the whole audience of a notice, whatever
 *  their push, email or category settings: those decide what interrupts someone, not what they can look up later. */
type ActivityKind = 'team' | 'marketplace' | 'account' | 'news';
interface ActivityRow {
  user_id: string;
  kind: ActivityKind;
  event: string;
  title: string;
  body: string;
  url: string | null;
  dedupe: string;
}

function activityFor(userIds: string[], kind: ActivityKind, event: string, title: string, body: string, url: string | null, dedupe: string): ActivityRow[] {
  return userIds.map((user_id) => ({ user_id, kind, event, title: clip(title, 200), body: clip(body, 500), url, dedupe }));
}

/** Saves activity rows (once per person per notice). A failure is logged and never stops the push or email. */
async function recordActivity(rows: ActivityRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('activity').upsert(rows.slice(i, i + 500), { onConflict: 'user_id,dedupe', ignoreDuplicates: true });
    if (error) console.error('activity insert failed', error.message);
  }
}

/** Sets each push's app icon number: unread messages plus unread activity. */
async function withBadges(messages: PushMessage[]): Promise<PushMessage[]> {
  const users = [...new Set(messages.map((m) => m._user).filter((u): u is string => !!u))];
  const counts = new Map<string, number>();
  for (let i = 0; i < users.length; i += 500) {
    for (const [k, v] of await unreadCounts(users.slice(i, i + 500))) counts.set(k, v);
  }
  return messages.map((m) => (m._user && counts.has(m._user) ? { ...m, badge: counts.get(m._user) } : m));
}

interface Outgoing {
  push: PushMessage[];
  emails: Email[];
  activity: ActivityRow[];
  /** The team it's about, for the notification log. */
  groupId?: string;
}

async function buildGroupNotice(input: Event): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [], activity: [] };

  if (input.event === 'announcement') {
    const { data: row } = await supabase.from('announcements').select('group_id, author_id, body, email_all, created_at').eq('id', input.payload.id).maybeSingle();
    const a = row as { group_id: string; author_id: string; body: string; email_all: boolean; created_at: string } | null;
    if (!a || !isFresh(a.created_at)) return none;
    const [{ data: group }, { data: author }, audience] = await Promise.all([
      supabase.from('groups').select('name').eq('id', a.group_id).single(),
      supabase.from('profiles').select('display_name').eq('id', a.author_id).single(),
      groupAudience(a.group_id, a.author_id),
    ]);
    const recipients = await wanting(audience, 'team');
    const groupName = (group as { name: string } | null)?.name ?? 'Your group';
    const authorName = (author as { display_name: string } | null)?.display_name ?? 'A manager';
    const tokens = await tokensFor(recipients);
    const path = `/groups/${a.group_id}`;
    const push = recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({ to, _user: uid, title: `Announcement · ${groupName}`, body: clip(a.body, 160), data: { url: path }, sound: 'default' as const })),
    );
    const emails = a.email_all
      ? (await emailEveryone(recipients)).map((to) =>
          composeEmail(to, `${oneLine(groupName, 60)}: ${oneLine(a.body, 70)}`, `${groupName}: announcement`, [a.body, `From ${authorName}`], {
            path,
            footer: FOOTERS.groupEmail,
          }),
        )
      : (await emailFallback(recipients, tokens)).map((to) =>
          emailFor(to, `Announcement from ${clip(groupName, 60)}`, `${groupName}: announcement`, [a.body, `From ${authorName}`], path),
        );
    const activity = activityFor(audience, 'team', input.event, `Announcement · ${groupName}`, `${authorName}: ${a.body}`, path, `announcement:${input.payload.id}`);
    return { push, emails, activity, groupId: a.group_id };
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
    const [{ data: group }, audience, series] = await Promise.all([
      supabase.from('groups').select('name').eq('id', e.group_id).single(),
      groupAudience(e.group_id, e.created_by),
      e.series_id ? supabase.from('events').select('id', { count: 'exact', head: true }).eq('series_id', e.series_id) : Promise.resolve({ count: 1 }),
    ]);
    const count = series.count ?? 1;
    const recipients = await wanting(audience, 'team');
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
        // Going / Can't go answer this date (the first of a series).
        categoryId: 'event_answer' as const,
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
    const activity = activityFor(
      audience,
      'team',
      input.event,
      `New ${e.kind} · ${groupName}`,
      `${e.title}: ${count > 1 ? `${when}. First of ${count} dates.` : when}`,
      path,
      `event_created:${input.payload.id}`,
    );
    return { push, emails, activity, groupId: e.group_id };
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
    const [{ data: group }, audience] = await Promise.all([
      supabase.from('groups').select('name').eq('id', e.group_id).single(),
      groupAudience(e.group_id, e.updated_by),
    ]);
    const recipients = await wanting(audience, 'team');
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
    const activity = activityFor(
      audience,
      'team',
      input.event,
      `Changed: ${e.title}`,
      `${groupName} · now ${formatWhen(e.starts_at)} at ${e.location_name}`,
      path,
      `event_updated:${input.payload.id}:${e.updated_at}`,
    );
    return { push, emails, activity, groupId: e.group_id };
  }

  if (input.event === 'event_remind') {
    // Written by remind_unanswered() (an organizer; it already checked they manage the group and the daily limit) or by
    // app.auto_remind_tick() (no sender: the team's automatic reminder, Batch B).
    const { data: row } = await supabase.from('event_reminders').select('event_id, group_id, sent_by, created_at').eq('id', input.payload.id).maybeSingle();
    const r = row as { event_id: string; group_id: string; sent_by: string | null; created_at: string } | null;
    if (!r || !isFresh(r.created_at)) return none;
    const sentBy = r.sent_by;
    const [{ data: ev }, { data: group }, { data: sender }, { data: listed }, { data: answered }, { data: members }, { data: blockers }] = await Promise.all([
      supabase.from('events').select('title, starts_at, answer_days').eq('id', r.event_id).maybeSingle(),
      supabase.from('groups').select('name').eq('id', r.group_id).single(),
      sentBy ? supabase.from('profiles').select('display_name').eq('id', sentBy).single() : Promise.resolve({ data: null }),
      supabase.from('event_reminder_recipients').select('user_id').eq('reminder_id', input.payload.id),
      supabase.from('event_responses').select('user_id').eq('event_id', r.event_id),
      supabase.from('group_members').select('user_id').eq('group_id', r.group_id),
      sentBy ? supabase.from('user_blocks').select('blocker_id').eq('blocked_id', sentBy) : Promise.resolve({ data: [] }),
    ]);
    const e = ev as { title: string; starts_at: string; answer_days: number | null } | null;
    if (!e || new Date(e.starts_at).getTime() <= Date.now()) return none;
    // Someone may have answered, left the team or blocked the sender since the reminder was recorded.
    const ids = (rows: unknown, key: string) => new Set(((rows as Record<string, string>[] | null) ?? []).map((x) => x[key]));
    const done = ids(answered, 'user_id');
    const stillMember = ids(members, 'user_id');
    const blockedBy = ids(blockers, 'blocker_id');
    const audience = ((listed as { user_id: string }[] | null) ?? [])
      .map((x) => x.user_id)
      .filter((uid) => uid !== sentBy && stillMember.has(uid) && !done.has(uid) && !blockedBy.has(uid));
    const recipients = await wanting(audience, 'team');
    const groupName = (group as { name: string } | null)?.name ?? 'Your team';
    const senderName = (sender as { display_name: string } | null)?.display_name ?? (sentBy ? 'An organizer' : null);
    const when = formatShortWhen(e.starts_at);
    const dueAt = e.answer_days ? new Date(new Date(e.starts_at).getTime() - e.answer_days * 86_400_000).toISOString() : null;
    const due = dueAt && new Date(dueAt).getTime() > Date.now() ? formatShortWhen(dueAt) : null;
    // A person asking: "Sam C. is asking." The team's automatic reminder: the deadline if there is one.
    const tail = senderName ? `${clip(senderName, 40)} is asking.` : due ? `Answer by ${due}.` : 'Tap to answer.';
    const path = `/events/${r.event_id}`;
    const body = `${clip(e.title, 60)}, ${when} · ${clip(groupName, 40)}. ${tail}`;
    const tokens = await tokensFor(recipients);
    const push = recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({ to, _user: uid, title: 'Are you going?', body, data: { url: path }, sound: 'default' as const, categoryId: 'event_answer' as const })),
    );
    const who = senderName ? `${senderName} asked everyone on ${groupName} who hasn't answered yet.` : `${groupName} asks everyone who hasn't answered yet.`;
    const emails = (await emailFallback(recipients, tokens)).map((to) =>
      composeEmail(
        to,
        `Are you going? ${oneLine(e.title, 60)}, ${formatShortWhen(e.starts_at)}`,
        'Are you going?',
        [`${e.title}: ${formatWhen(e.starts_at)}.`, due ? `${who} Please answer by ${due}.` : who],
        { path, button: 'Answer in TeamIn', footer: FOOTERS.member },
      ),
    );
    const activity = activityFor(
      audience,
      'team',
      input.event,
      `Are you going? ${e.title}`,
      `${when} · ${groupName}. ${tail}`,
      path,
      `event_remind:${input.payload.id}`,
    );
    return { push, emails, activity, groupId: r.group_id };
  }

  if (input.event === 'event_cancelled') {
    // Written by a trigger when a manager deletes upcoming events (docs/notifications-design.md); one row per delete.
    const { data: row } = await supabase
      .from('event_cancellations')
      .select('group_id, title, kind, starts_at, location_name, occurrences, cancelled_by, created_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const c = row as {
      group_id: string;
      title: string;
      kind: string;
      starts_at: string;
      location_name: string;
      occurrences: number;
      cancelled_by: string | null;
      created_at: string;
    } | null;
    if (!c || !c.cancelled_by || !isFresh(c.created_at)) return none;
    const [{ data: group }, audience] = await Promise.all([
      supabase.from('groups').select('name').eq('id', c.group_id).single(),
      groupAudience(c.group_id, c.cancelled_by),
    ]);
    const recipients = await wanting(audience, 'team');
    const groupName = (group as { name: string } | null)?.name ?? 'Your group';
    const when = formatWhen(c.starts_at);
    const many = c.occurrences > 1;
    const path = `/groups/${c.group_id}`;
    const tokens = await tokensFor(recipients);
    const push = recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({
        to,
        _user: uid,
        title: `Cancelled: ${clip(c.title, 60)}`,
        body: many ? `${groupName} cancelled ${c.occurrences} dates, starting ${when}.` : `${groupName} · was ${when}.`,
        data: { url: path },
        sound: 'default' as const,
      })),
    );
    const emails = (await emailFallback(recipients, tokens)).map((to) =>
      emailFor(
        to,
        `Cancelled: ${clip(c.title, 60)} (${clip(groupName, 40)})`,
        `${c.title} is cancelled`,
        [
          many ? `${groupName} cancelled ${c.occurrences} dates of this ${c.kind}, starting ${when}.` : `${groupName} cancelled this ${c.kind}.`,
          many ? `First cancelled date: ${when}${c.location_name ? ` at ${c.location_name}` : ''}` : `It was ${when}${c.location_name ? ` at ${c.location_name}` : ''}.`,
        ],
        path,
      ),
    );
    const activity = activityFor(
      audience,
      'team',
      input.event,
      `Cancelled: ${c.title}`,
      many ? `${groupName} cancelled ${c.occurrences} dates, starting ${when}.` : `${groupName} · was ${when}.`,
      path,
      `event_cancelled:${input.payload.id}`,
    );
    return { push, emails, activity, groupId: c.group_id };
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
  // Child-safety reports are due in 2 hours (admin_safety_queue) and say so up front.
  const urgent = report.category === 'child_safety';
  const heading = `${urgent ? 'URGENT: ' : ''}New report: ${category}`;
  const lines = [`A member reported ${target}.`, `Details: ${clip(report.reason, 500)}`, urgent ? 'Please review it within 2 hours.' : 'Please review it within 24 hours.'];
  return [
    composeEmail(to, `${urgent ? 'URGENT ' : ''}TeamIn report: ${category} (${target})`, heading, lines, {
      path: '/admin/reports',
      button: 'Open the report queue',
      footer: FOOTERS.staff,
      logBody: false,
    }),
  ];
}

/** Push, or email if push can't reach them, to the reporter. Says only that it was reviewed. */
async function buildReportFeedback(input: Extract<Event, { event: 'report_resolved' }>): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [], activity: [] };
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
  const emails = addresses.map((to) =>
    composeEmail(to, title, title, [body, 'Thank you for helping keep TeamIn safe.'], { path: '/settings/privacy', footer: FOOTERS.account }),
  );
  const activity = activityFor([report.reporter_id], 'account', input.event, title, body, '/settings/privacy', `report_resolved:${input.payload.kind}:${input.payload.id}`);
  return { push, emails, activity };
}

// --- Sanctions and appeals (docs/safety-center-design.md) -------------------------------------------

/** Push, or email if push can't reach them, to one person. */
async function toPerson(userId: string, title: string, body: string, lines: string[], path: string, event: string, dedupe: string): Promise<Outgoing> {
  const tokens = await tokensFor([userId]);
  const push: PushMessage[] = (tokens.get(userId) ?? []).map((to) => ({ to, _user: userId, title, body, data: { url: path }, sound: 'default' }));
  const emails = (await emailFallback([userId], tokens)).map((to) => composeEmail(to, title, title, lines, { path, footer: FOOTERS.account }));
  const activity = activityFor([userId], 'account', event, title, lines.join(' '), path, dedupe);
  return { push, emails, activity };
}

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: Deno.env.get('EMAIL_TIME_ZONE') || 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

/** Tells someone their account was suspended or banned, with the message staff chose (never a report quote). */
async function buildSanctionNotice(userId: string): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [], activity: [] };
  const { data } = await supabase.from('profiles').select('banned_at, suspended_until, suspended_at, sanction_message').eq('id', userId).maybeSingle();
  const p = data as { banned_at: string | null; suspended_until: string | null; suspended_at: string | null; sanction_message: string | null } | null;
  if (!p) return none;
  const banned = !!p.banned_at && isFresh(p.banned_at);
  const suspended = !banned && !!p.suspended_until && !!p.suspended_at && isFresh(p.suspended_at);
  if (!banned && !suspended) return none;
  const title = banned ? 'Your TeamIn account was banned' : 'Your TeamIn account is suspended';
  const what = banned ? 'You can no longer post on TeamIn.' : `You can't post until ${formatDate(p.suspended_until!)}.`;
  const reason = p.sanction_message ? `Reason: ${p.sanction_message}` : 'It broke our Community Guidelines.';
  return toPerson(
    userId,
    title,
    `${what} You can appeal from Me.`,
    [what, reason, 'If you think this is a mistake, you can appeal once from the Me tab.'],
    '/me',
    'sanction',
    `sanction:${banned ? p.banned_at : p.suspended_at}`,
  );
}

/** Emails the moderation inbox about a new appeal. The appeal text is the person's own words about their own account. */
async function buildAppealAlert(appealId: string): Promise<Email[]> {
  const { data } = await supabase.from('moderation_appeals').select('sanction_kind, message, created_at').eq('id', appealId).maybeSingle();
  const a = data as { sanction_kind: string; message: string; created_at: string } | null;
  if (!a || !isFresh(a.created_at)) return [];
  const to = Deno.env.get('MODERATION_EMAIL') || 'support@jointeamin.com';
  const heading = `New appeal against a ${a.sanction_kind}`;
  const lines = [`Appeal: ${clip(a.message, 1000)}`, 'Please review it within 24 hours.'];
  return [composeEmail(to, `TeamIn appeal (${a.sanction_kind})`, heading, lines, { path: '/admin/appeals', button: 'Open appeals', footer: FOOTERS.staff, logBody: false })];
}

/** Tells the person how their appeal was decided, with the moderator's response. */
async function buildAppealDecision(appealId: string): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [], activity: [] };
  const { data } = await supabase.from('moderation_appeals').select('user_id, status, response, resolved_at').eq('id', appealId).maybeSingle();
  const a = data as { user_id: string; status: string; response: string | null; resolved_at: string | null } | null;
  if (!a || a.status === 'open' || !isFresh(a.resolved_at)) return none;
  const overturned = a.status === 'overturned';
  const title = overturned ? 'Your appeal was accepted' : 'Your appeal was reviewed';
  const body = overturned ? 'Your account is back to normal.' : 'The decision stays in place.';
  const lines = [body, ...(a.response ? [`From the moderator: ${a.response}`] : [])];
  return toPerson(a.user_id, title, body, lines, '/me', 'appeal_resolved', `appeal_resolved:${appealId}`);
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
  status: 'sent' | 'failed' | 'paused';
  error: string | null;
  broadcast_id: string | null;
  title: string | null;
  body: string | null;
  group_id: string | null;
}

async function writeLog(rows: LogRow[]): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('notification_log').insert(rows.slice(i, i + 500));
    if (error) console.error('notification_log insert failed', error.message);
  }
}

// --- Admin switches (docs/notification-controls-design.md) ----------------------------------------------

/** Safety and account notices people must get: never paused. */
const ALWAYS_ON = new Set(['sanction', 'appeal_resolved', 'report_resolved', 'broadcast_test']);

/** The switch a logged event name belongs to. */
const switchKey = (event: string) => (event.startsWith('broadcast_') && event !== 'broadcast_test' ? 'broadcast' : event);

type Switches = Map<string, { push: boolean | null; email: boolean | null }>;

/** Reads the switches. Cached for 15 seconds per warm instance so a broadcast doesn't re-read them for every batch. If
 *  they can't be read, everything is allowed: a failed lookup must not silently stop notices. */
let switchCache: { at: number; value: Switches } | null = null;
async function switches(): Promise<Switches> {
  if (switchCache && Date.now() - switchCache.at < 15_000) return switchCache.value;
  const { data, error } = await supabase.from('notification_switches').select('key, push, email');
  const value: Switches = new Map();
  if (error) console.error('notification_switches read failed', error.message);
  for (const r of (data as { key: string; push: boolean | null; email: boolean | null }[] | null) ?? []) value.set(r.key, { push: r.push, email: r.email });
  switchCache = { at: Date.now(), value };
  return value;
}

async function allowed(event: string, channel: 'push' | 'email'): Promise<boolean> {
  if (ALWAYS_ON.has(event)) return true;
  const all = await switches();
  if (all.get('all')?.[channel] === false) return false;
  return all.get(switchKey(event))?.[channel] !== false;
}

/** Log-safe text: one line, clipped. */
const logText = (s: string | null | undefined, n: number) => (s == null ? null : oneLine(s, n) || null);

/** Sends emails through Resend in batches of 100 (one recipient each) and logs each one. Returns how many went out.
 *  If an admin paused this type's email, nothing is sent and each is logged as paused. */
async function sendEmails(emails: Email[], event = 'email', broadcastId: string | null = null, groupId: string | null = null): Promise<number> {
  if (emails.length === 0) return 0;
  const row = (m: Email, status: LogRow['status'], error: string | null): LogRow => ({
    event,
    channel: 'email',
    user_id: m._user ?? emailOwner.get(m.to) ?? null,
    ok: status === 'sent',
    status,
    error,
    broadcast_id: broadcastId,
    title: logText(m.subject, 300),
    body: logText(m._logBody, 600),
    group_id: groupId,
  });
  const done = (batch: Email[]) => batch.forEach((m) => emailOwner.delete(m.to));
  if (!(await allowed(event, 'email'))) {
    await writeLog(emails.map((m) => row(m, 'paused', null)));
    done(emails);
    return 0;
  }
  const key = resendKey();
  const from = Deno.env.get('EMAIL_FROM');
  if (!key || !from) {
    done(emails);
    return 0;
  }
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
    await writeLog(batch.map((m) => row(m, res.ok ? 'sent' : 'failed', error)));
    done(batch);
  }
  return sent;
}

/** Sends pushes through Expo in batches of 100 and logs each ticket. Returns sent and failed counts.
 *  If an admin paused this type's push, nothing is sent and each is logged as paused. */
async function sendPush(
  messages: PushMessage[],
  event: string,
  broadcastId: string | null = null,
  shouldStop?: () => Promise<boolean>,
  groupId: string | null = null,
): Promise<{ sent: number; failed: number; stopped: boolean; paused: boolean }> {
  const row = (m: PushMessage, status: LogRow['status'], error: string | null): LogRow => ({
    event,
    channel: 'push',
    user_id: m._user ?? null,
    ok: status === 'sent',
    status,
    error,
    broadcast_id: broadcastId,
    title: logText(m._logTitle ?? m.title, 300),
    body: m._logBody === undefined ? logText(m.body, 600) : logText(m._logBody, 600),
    group_id: groupId,
  });
  if (messages.length > 0 && !(await allowed(event, 'push'))) {
    await writeLog(messages.map((m) => row(m, 'paused', null)));
    return { sent: 0, failed: 0, stopped: false, paused: true };
  }
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < messages.length; i += 100) {
    if (shouldStop && (await shouldStop())) return { sent, failed, stopped: true, paused: false };
    const batch = messages.slice(i, i + 100);
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(batch.map(({ _user: _u, _logTitle: _t, _logBody: _b, ...m }) => m)),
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
      return row(m, ok ? 'sent' : 'failed', ok ? null : (t?.message ?? `expo ${res.status}`).slice(0, 200));
    });
    sent += rows.filter((r) => r.ok).length;
    failed += rows.filter((r) => !r.ok).length;
    await writeLog(rows);
  }
  return { sent, failed, stopped: false, paused: false };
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
  const subject = `${test ? '[Test] ' : ''}${b.title}`;
  let footer: string = FOOTERS.service;
  let footerLink: EmailButton | null = null;
  let headers: Record<string, string> | undefined;
  if (b.kind === 'promotion') {
    if (!address) return null;
    const token = await unsubscribeToken(userId);
    if (!token) return null;
    const unsub = unsubscribeUrl(token);
    headers = { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
    footer = `You're getting this because you turned on Offers and news in TeamIn.\nTeamIn · ${address}`;
    footerLink = { label: 'Unsubscribe', url: unsub };
  }
  return composeEmail(to, subject, b.title, [b.body], { path: b.link ?? '/', footer, footerLink, headers, user: userId });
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
  let push = { sent: 0, failed: 0, stopped: false, paused: false };
  let emailSent = 0;
  let emailFailed = 0;
  let recipients = 0;
  let error: string | null = null;
  try {
    const { data, error: rErr } = await supabase.rpc('broadcast_recipients_service', { p_id: id });
    if (rErr) throw rErr;
    const people = (data as Recipient[] | null) ?? [];
    recipients = people.length;
    await recordActivity(activityFor(people.map((p) => p.user_id), 'news', `broadcast_${b.kind}`, b.title, b.body, b.link ?? null, `broadcast:${id}`));
    const pushPeople = b.channels === 'email' ? [] : people.filter((p) => p.has_device && p.wants_push);
    const pushed = new Set(pushPeople.map((p) => p.user_id));
    const tokens = await iosTokens([...pushed]);
    const url = b.link ?? '/';
    const messages: PushMessage[] = pushPeople.flatMap((p) =>
      (tokens.get(p.user_id) ?? []).map((to) => ({ to, _user: p.user_id, title: b.title, body: clip(b.body, 178), data: { url }, sound: 'default' as const })),
    );
    push = await sendPush(await withBadges(messages), `broadcast_${b.kind}`, id, cancelled);

    if (!push.stopped && b.channels !== 'push') {
      // 'email': everyone who takes email. 'push_email': email only those push couldn't reach.
      const emailPeople = people.filter((p) => p.email && p.wants_email && (b.channels === 'email' || !pushed.has(p.user_id)));
      const address = b.kind === 'promotion' ? await mailingAddress() : null;
      const emailPaused = !(await allowed(`broadcast_${b.kind}`, 'email'));
      for (let i = 0; i < emailPeople.length; i += 100) {
        if (await cancelled()) break;
        const emails = (await Promise.all(emailPeople.slice(i, i + 100).map((p) => broadcastEmail(b, p.email!, p.user_id, address, false)))).filter(
          (e): e is Email => e !== null,
        );
        const sent = await sendEmails(emails, `broadcast_${b.kind}`, id);
        emailSent += sent;
        // Paused email (admin switch) is logged as paused, not counted as failed.
        if (!emailPaused) emailFailed += emails.length - sent;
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

async function buildMessages(input: Event): Promise<{ push: PushMessage[]; groupId?: string }> {
  if (input.event === 'message') {
    const { data: msg } = await supabase
      .from('messages')
      .select('conversation_id, sender_id, body, kind, created_at, deleted_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const m = msg as { conversation_id: string; sender_id: string; body: string; kind: string; created_at: string; deleted_at: string | null } | null;
    if (!m || m.deleted_at || !isFresh(m.created_at)) return { push: [] };
    const [{ data: members }, { data: sender }, { data: convo }, { data: blockers }] = await Promise.all([
      supabase.from('conversation_members').select('user_id, viewing_until, muted').eq('conversation_id', m.conversation_id).neq('user_id', m.sender_id),
      supabase.from('profiles').select('display_name').eq('id', m.sender_id).single(),
      supabase.from('conversations').select('type, group_id, groups(name), listings(title)').eq('id', m.conversation_id).single(),
      supabase.from('user_blocks').select('blocker_id').eq('blocked_id', m.sender_id),
    ]);
    // People who blocked the sender get no push for their messages.
    const blockedBy = new Set(((blockers as { blocker_id: string }[] | null) ?? []).map((b) => b.blocker_id));
    // Nor do members who muted the chat or have it on screen right now (viewing heartbeat).
    const now = Date.now();
    const c = convo as { group_id?: string | null; groups?: { name: string } | null; listings?: { title: string } | null } | null;
    const listingTitle = c?.listings?.title ?? null;
    // Offer steps and listing status lines are marketplace activity; people's own words are messages.
    const automatic = m.kind === 'offer_event' || m.kind === 'system';
    const category: Category = automatic && listingTitle ? 'marketplace' : 'messages';
    const recipients = await wanting(
      ((members as { user_id: string; viewing_until: string | null; muted: boolean }[] | null) ?? [])
        .filter((r) => !r.muted && (!r.viewing_until || new Date(r.viewing_until).getTime() <= now))
        .map((r) => r.user_id)
        .filter((uid) => !blockedBy.has(uid)),
      category,
    );
    const senderName = (sender as { display_name: string } | null)?.display_name ?? 'Someone';
    const groupName = c?.groups?.name;
    const item = listingTitle ? clip(listingTitle, 50) : null;
    // A status line ("This listing expired") isn't something the seller typed, so it's titled with the listing.
    const title = m.kind === 'system' && item ? item : item ? `${senderName} · ${item}` : groupName ? `${senderName} in ${groupName}` : senderName;
    const body = clip(m.body, 140);
    const tokens = await tokensFor(recipients);
    // The log names who wrote, never what they wrote (docs/notification-controls-design.md).
    const logTitle = m.kind === 'system' || m.kind === 'offer_event' ? (item ? `Listing update · ${item}` : 'Chat update') : `Chat message from ${senderName}`;
    const push = recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({
        to,
        _user: uid,
        title,
        body,
        data: { url: `/conversations/${m.conversation_id}` },
        sound: 'default' as const,
        _logTitle: logTitle,
        _logBody: null,
      })),
    );
    return { push, groupId: c?.group_id ?? undefined };
  }

  return { push: [] };
}

/** Unread messages per person, for the app icon badge (same count as the inbox). */
async function unreadCounts(userIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (userIds.length === 0) return map;
  const { data } = await supabase.rpc('unread_counts_service', { p_users: userIds });
  for (const r of (data as { user_id: string; unread: number }[] | null) ?? []) map.set(r.user_id, r.unread);
  return map;
}

/** New members (to group admins) and listing expiry (to the seller), each with an email fallback. */
async function buildOtherNotice(input: Event): Promise<Outgoing> {
  const none: Outgoing = { push: [], emails: [], activity: [] };
  if (input.event === 'group_join') {
    const { group_id, user_id } = input.payload;
    const { data: row } = await supabase
      .from('group_members')
      .select('role, joined_at')
      .eq('group_id', group_id)
      .eq('user_id', user_id)
      .maybeSingle();
    const r = row as { role: string; joined_at: string } | null;
    if (!r || r.role !== 'member' || !isFresh(r.joined_at)) return none;
    const [{ data: admins }, { data: joiner }, { data: group }] = await Promise.all([
      supabase.from('group_members').select('user_id').eq('group_id', group_id).eq('role', 'admin').neq('user_id', user_id),
      supabase.from('profiles').select('display_name').eq('id', user_id).single(),
      supabase.from('groups').select('name').eq('id', group_id).single(),
    ]);
    // If an admin just approved this person's join request, they don't need "joined" about it.
    const { data: approval } = await supabase
      .from('join_requests')
      .select('decided_by, decided_at')
      .eq('group_id', group_id)
      .eq('user_id', user_id)
      .eq('status', 'approved')
      .order('decided_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const approver = approval && isFresh((approval as { decided_at: string | null }).decided_at) ? (approval as { decided_by: string | null }).decided_by : null;
    const adminIds = ((admins as { user_id: string }[] | null)?.map((a) => a.user_id) ?? []).filter((u) => u !== approver);
    const recipients = await wanting(adminIds, 'team');
    const tokens = await tokensFor(recipients);
    const joinerName = (joiner as { display_name: string } | null)?.display_name ?? 'Someone';
    const groupName = (group as { name: string } | null)?.name ?? 'your group';
    const path = `/groups/${group_id}`;
    const push = recipients.flatMap((uid) =>
      (tokens.get(uid) ?? []).map((to) => ({ to, _user: uid, title: `New member · ${clip(groupName, 50)}`, body: `${joinerName} joined.`, data: { url: path } })),
    );
    const emails = (await emailFallback(recipients, tokens)).map((to) =>
      emailFor(to, `${clip(joinerName, 40)} joined ${clip(groupName, 60)}`, `${joinerName} joined ${groupName}`, ['They can now see the group, its events and its chat.'], path),
    );
    const activity = activityFor(adminIds, 'team', input.event, `New member · ${groupName}`, `${joinerName} joined.`, path, `group_join:${group_id}:${user_id}:${r.joined_at}`);
    return { push, emails, activity, groupId: group_id };
  }

  if (input.event === 'join_request' || input.event === 'join_approved' || input.event === 'join_declined') {
    const { data: row } = await supabase
      .from('join_requests')
      .select('group_id, user_id, status, created_at, decided_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const r = row as { group_id: string; user_id: string; status: string; created_at: string; decided_at: string | null } | null;
    if (!r) return none;
    const { data: group } = await supabase.from('groups').select('name').eq('id', r.group_id).single();
    const groupName = (group as { name: string } | null)?.name ?? 'the team';
    const path = `/groups/${r.group_id}`;

    if (input.event === 'join_request') {
      if (r.status !== 'pending' || !isFresh(r.created_at)) return none;
      const [{ data: admins }, { data: who }, { data: blockers }] = await Promise.all([
        supabase.from('group_members').select('user_id').eq('group_id', r.group_id).eq('role', 'admin'),
        supabase.from('profiles').select('display_name').eq('id', r.user_id).single(),
        supabase.from('user_blocks').select('blocker_id').eq('blocked_id', r.user_id),
      ]);
      const blockedBy = new Set(((blockers as { blocker_id: string }[] | null) ?? []).map((b) => b.blocker_id));
      const adminIds = ((admins as { user_id: string }[] | null) ?? []).map((a) => a.user_id).filter((u) => !blockedBy.has(u));
      const name = (who as { display_name: string } | null)?.display_name ?? 'Someone';
      const recipients = await wanting(adminIds, 'team');
      const tokens = await tokensFor(recipients);
      const title = `Join request · ${clip(groupName, 50)}`;
      const body = `${clip(name, 40)} wants to join. Tap to approve or decline.`;
      const push = recipients.flatMap((uid) => (tokens.get(uid) ?? []).map((to) => ({ to, _user: uid, title, body, data: { url: path }, sound: 'default' as const })));
      const emails = (await emailFallback(recipients, tokens)).map((to) =>
        emailFor(to, `${clip(name, 40)} wants to join ${clip(groupName, 60)}`, `${name} wants to join ${groupName}`, ['Approve or decline the request on the team screen.'], path),
      );
      const activity = activityFor(adminIds, 'team', input.event, title, `${name} wants to join.`, path, `join_request:${input.payload.id}`);
      return { push, emails, activity, groupId: r.group_id };
    }

    // Approved or declined: only the person who asked, and only right after the decision.
    const approved = input.event === 'join_approved';
    if (r.status !== (approved ? 'approved' : 'declined') || !isFresh(r.decided_at)) return none;
    if (!approved) {
      return {
        push: [],
        emails: [],
        activity: activityFor([r.user_id], 'team', input.event, 'Request not approved', `Your request to join ${groupName} wasn't approved.`, null, `join_declined:${input.payload.id}`),
      };
    }
    const recipients = await wanting([r.user_id], 'team');
    const tokens = await tokensFor(recipients);
    const title = `You're in: ${clip(groupName, 50)}`;
    const body = 'See the schedule and say hi in the team chat.';
    const push = recipients.flatMap((uid) => (tokens.get(uid) ?? []).map((to) => ({ to, _user: uid, title, body, data: { url: path }, sound: 'default' as const })));
    const emails = (await emailFallback(recipients, tokens)).map((to) =>
      emailFor(to, `You're in: ${clip(groupName, 60)}`, `Welcome to ${groupName}`, ['An admin approved your request. You can now see the schedule, answer events and use the team chat.'], path),
    );
    const activity = activityFor([r.user_id], 'team', input.event, title, body, path, `join_approved:${input.payload.id}`);
    return { push, emails, activity, groupId: r.group_id };
  }

  if (input.event === 'listing_expiring') {
    const { data: row } = await supabase
      .from('listings')
      .select('seller_id, title, kind, status, expires_at, expiry_reminded_at')
      .eq('id', input.payload.id)
      .maybeSingle();
    const l = row as { seller_id: string; title: string; kind: string; status: string; expires_at: string; expiry_reminded_at: string | null } | null;
    if (!l || (l.status !== 'active' && l.status !== 'pending') || !isFresh(l.expiry_reminded_at)) return none;
    const recipients = await wanting([l.seller_id], 'marketplace');
    const days = Math.max(1, Math.ceil((new Date(l.expires_at).getTime() - Date.now()) / 86_400_000));
    const inDays = `${days} day${days === 1 ? '' : 's'}`;
    const title = clip(l.title, 60);
    const lesson = l.kind === 'lesson';
    // Lessons can't be marked sold; they're renewed or paused.
    const pushTitle = lesson ? 'Still taking students?' : 'Still selling?';
    const pushBody = lesson ? `${title} expires in ${inDays}. Renew it to keep it listed.` : `${title} expires in ${inDays}. Renew it or mark it sold.`;
    const path = `/listings/${input.payload.id}`;
    const tokens = await tokensFor(recipients);
    const push = (tokens.get(l.seller_id) ?? []).map((to) => ({ to, _user: l.seller_id, title: pushTitle, body: pushBody, data: { url: path } }));
    const emails = (await emailFallback(recipients, tokens)).map((to) =>
      emailFor(
        to,
        `${lesson ? 'Your lesson listing' : 'Your listing'} expires in ${inDays}`,
        `${l.title} expires in ${inDays}`,
        [
          lesson
            ? 'Renew it to keep it in the marketplace for another 30 days, or pause it if you are not taking new students.'
            : 'Renew it to keep it in the marketplace for another 30 days, or mark it sold if it found a buyer.',
        ],
        path,
      ),
    );
    const activity = activityFor([l.seller_id], 'marketplace', input.event, pushTitle, pushBody, path, `listing_expiring:${input.payload.id}:${l.expiry_reminded_at}`);
    return { push, emails, activity };
  }

  return none;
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
    let activity: ActivityRow[] = [];
    let groupId: string | null = null;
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
      activity = out.activity;
      emailed = await sendEmails(out.emails, input.event);
    } else if (input.event === 'report_resolved') {
      const out = await buildReportFeedback(input);
      messages = out.push;
      activity = out.activity;
      emailed = await sendEmails(out.emails, input.event);
    } else if (input.event === 'announcement' || input.event === 'event_created' || input.event === 'event_updated' || input.event === 'event_cancelled' || input.event === 'event_remind') {
      const out = await buildGroupNotice(input);
      messages = out.push;
      activity = out.activity;
      groupId = out.groupId ?? null;
      emailed = await sendEmails(out.emails, input.event, null, groupId);
    } else if (
      input.event === 'group_join' ||
      input.event === 'listing_expiring' ||
      input.event === 'join_request' ||
      input.event === 'join_approved' ||
      input.event === 'join_declined'
    ) {
      const out = await buildOtherNotice(input);
      messages = out.push;
      activity = out.activity;
      groupId = out.groupId ?? null;
      emailed = await sendEmails(out.emails, input.event, null, groupId);
    } else if (input.event === 'wallet_redemption') {
      // The person just redeemed the code on screen; a push saying so added nothing (docs/notifications-design.md).
      messages = [];
    } else {
      const out = await buildMessages(input);
      messages = out.push;
      groupId = out.groupId ?? null;
    }
    // Activity first, so the icon number on these pushes already counts it.
    await recordActivity(activity);
    if (messages.length === 0) return Response.json({ sent: 0, emailed });
    const { sent } = await sendPush(await withBadges(messages), input.event, null, undefined, groupId);
    return Response.json({ sent, emailed });
  } catch (e) {
    console.error('notify failed', e);
    return new Response('Internal error', { status: 500 });
  }
});
