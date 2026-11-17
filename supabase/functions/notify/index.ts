// Team Joined `notify` edge function.
//
// Called only by database triggers (app.notify) with { event, payload }, where
// payload carries row ids and nothing else. Every request must carry the shared
// secret from Vault in `x-notify-secret`; the function reads the same secret
// through the service-role-only `notify_shared_secret` RPC. Sender, text and
// recipients are always re-read from the database, never taken from the
// request, and rows older than MAX_AGE_MS are ignored to limit replays.
// Message pushes skip anyone who has blocked the sender, muted the chat, or has it open.
// listing_expiring (from the hourly lifecycle job) reminds the seller 7 days before expiry.
//
// Deploy: supabase functions deploy notify   (or the Supabase MCP)
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'npm:@supabase/supabase-js@2';

const MAX_AGE_MS = 5 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Event =
  | { event: 'message'; payload: { id: string } }
  | { event: 'group_join'; payload: { group_id: string; user_id: string } }
  | { event: 'wallet_redemption'; payload: { id: string } }
  | { event: 'listing_expiring'; payload: { id: string } };

interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: { url: string };
  sound?: 'default';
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
  if ((event === 'message' || event === 'wallet_redemption' || event === 'listing_expiring') && isId(payload.id)) {
    return { event, payload: { id: payload.id } };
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
      (tokens.get(uid) ?? []).map((to) => ({ to, title, body, data: { url: `/conversations/${m.conversation_id}` }, sound: 'default' as const })),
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
    return recipients.flatMap((uid) => (tokens.get(uid) ?? []).map((to) => ({ to, title: 'New member', body, data: { url: `/groups/${group_id}` } })));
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
    const messages = await buildMessages(input);
    if (messages.length === 0) return Response.json({ sent: 0 });

    // Expo accepts up to 100 messages per request.
    let sent = 0;
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(chunk),
      });
      if (!res.ok) console.error('expo push error', res.status, await res.text());
      else sent += chunk.length;
    }
    return Response.json({ sent });
  } catch (e) {
    console.error('notify failed', e);
    return new Response('Internal error', { status: 500 });
  }
});
