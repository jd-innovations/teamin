// Team Joined `notify` edge function.
//
// Called by database triggers (app.notify) with { event, payload }. Resolves
// recipients and their Expo push tokens with the service role, then sends
// through Expo's push API. iOS only at launch; web tokens are ignored.
//
// Deploy: supabase functions deploy notify   (or the Supabase MCP)
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'npm:@supabase/supabase-js@2';

type Event =
  | { event: 'message'; payload: { message_id: string; conversation_id: string; sender_id: string; body: string } }
  | { event: 'group_join'; payload: { group_id: string; user_id: string } }
  | { event: 'wallet_redemption'; payload: { redemption_id: string; code_id: string; user_id: string } };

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

async function tokensFor(userIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (userIds.length === 0) return map;
  const { data, error } = await supabase.from('push_tokens').select('user_id, token').in('user_id', userIds).neq('platform', 'web');
  if (error) throw error;
  for (const row of data as { user_id: string; token: string }[]) {
    map.set(row.user_id, [...(map.get(row.user_id) ?? []), row.token]);
  }
  return map;
}

async function buildMessages(input: Event): Promise<PushMessage[]> {
  if (input.event === 'message') {
    const { conversation_id, sender_id, body } = input.payload;
    const [{ data: members }, { data: sender }, { data: convo }] = await Promise.all([
      supabase.from('conversation_members').select('user_id').eq('conversation_id', conversation_id).neq('user_id', sender_id),
      supabase.from('profiles').select('display_name').eq('id', sender_id).single(),
      supabase.from('conversations').select('type, group_id, groups(name)').eq('id', conversation_id).single(),
    ]);
    const recipients = (members as { user_id: string }[] | null)?.map((m) => m.user_id) ?? [];
    const senderName = (sender as { display_name: string } | null)?.display_name ?? 'Someone';
    const groupName = (convo as { groups?: { name: string } | null } | null)?.groups?.name;
    const title = groupName ? `${senderName} in ${groupName}` : senderName;
    const tokens = await tokensFor(recipients);
    return recipients.flatMap((uid) => (tokens.get(uid) ?? []).map((to) => ({ to, title, body, data: { url: `/conversations/${conversation_id}` }, sound: 'default' as const })));
  }

  if (input.event === 'group_join') {
    const { group_id, user_id } = input.payload;
    const [{ data: admins }, { data: joiner }, { data: group }] = await Promise.all([
      supabase.from('group_members').select('user_id').eq('group_id', group_id).eq('role', 'admin').neq('user_id', user_id),
      supabase.from('profiles').select('display_name').eq('id', user_id).single(),
      supabase.from('groups').select('name').eq('id', group_id).single(),
    ]);
    const recipients = (admins as { user_id: string }[] | null)?.map((m) => m.user_id) ?? [];
    const tokens = await tokensFor(recipients);
    const body = `${(joiner as { display_name: string } | null)?.display_name ?? 'Someone'} joined ${(group as { name: string } | null)?.name ?? 'your group'}`;
    return recipients.flatMap((uid) => (tokens.get(uid) ?? []).map((to) => ({ to, title: 'New member', body, data: { url: `/groups/${group_id}` } })));
  }

  if (input.event === 'wallet_redemption') {
    const { code_id, user_id } = input.payload;
    const [{ data: code }, tokens] = await Promise.all([supabase.from('promo_codes').select('title, discount_text').eq('id', code_id).single(), tokensFor([user_id])]);
    const c = code as { title: string; discount_text: string } | null;
    return (tokens.get(user_id) ?? []).map((to) => ({ to, title: 'Code redeemed', body: `${c?.title ?? 'Your code'} (${c?.discount_text ?? ''}) is in your wallet.`, data: { url: '/wallet' } }));
  }

  return [];
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  let input: Event;
  try {
    input = (await req.json()) as Event;
  } catch {
    return new Response('Bad request', { status: 400 });
  }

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
