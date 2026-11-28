// TeamIn `unsubscribe` edge function (docs/messages-design.md).
//
// Public (deploy with verify_jwt off): opened from promotional emails. GET /unsubscribe?t=<token> (the link) and
// POST (the List-Unsubscribe one-click header) both turn off "Offers and news" for that person. The token is
// `<user id>.<HMAC-SHA256 of "unsubscribe:<user id>">` keyed with the notify secret, checked in constant time.
// Every request gets the same answer, so the link can't be used to find out who has an account.
// jointeamin.com/unsubscribe/<token> is rewritten here by vercel.json.
//
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'npm:@supabase/supabase-js@2';

const TOKEN = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

let cachedSecret: string | null = null;
async function secret(): Promise<string | null> {
  if (cachedSecret) return cachedSecret;
  const { data, error } = await supabase.rpc('notify_shared_secret');
  if (error || typeof data !== 'string' || data.length < 32) return null;
  cachedSecret = data;
  return cachedSecret;
}

const b64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function sameString(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

/** The user id if the token is genuine, otherwise null. */
async function verify(token: string): Promise<string | null> {
  const m = TOKEN.exec(token);
  const key = await secret();
  if (!m || !key) return null;
  const hmacKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = b64url(await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(`unsubscribe:${m[1]}`)));
  return (await sameString(expected, m[2])) ? m[1] : null;
}

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unsubscribed · TeamIn</title></head>
<body style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:480px;margin:64px auto;padding:0 24px;color:#111;line-height:1.5">
<h1 style="font-size:24px">You're unsubscribed</h1>
<p>You won't get offers and news from TeamIn any more. Messages about your account, your groups and safety still arrive.</p>
<p>You can turn offers back on any time in the TeamIn app under Me.</p>
</body></html>`;

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const token = new URL(req.url).searchParams.get('t') ?? '';
  try {
    const userId = await verify(token);
    if (userId) {
      const { error } = await supabase
        .from('user_settings')
        .upsert({ user_id: userId, marketing_opt_in: false, marketing_opt_in_at: null }, { onConflict: 'user_id' });
      if (error) console.error('unsubscribe update failed', error.message);
    }
  } catch (e) {
    console.error('unsubscribe failed', e instanceof Error ? e.message : e);
  }
  return new Response(req.method === 'POST' ? 'ok' : PAGE, {
    status: 200,
    headers: { 'Content-Type': req.method === 'POST' ? 'text/plain' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
});
