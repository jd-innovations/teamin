// TeamIn `invite-preview` edge function (docs/invite-preview-design.md, flow plan Batch D).
//
// Public (deploy with verify_jwt off): the sign-in and join screens call it for an invite link's code, before or after
// sign-in. POST {"code": "..."} → {"status":"found","name","sport","coverUrl","approveMembers"} | {"status":"not_found"},
// or 429 {"status":"rate_limited"}. Nothing else about the team is returned. Limits live in invite_preview_service:
// 30 lookups an hour per visitor and 3000 an hour in total. The visitor key is an HMAC of the client IP (Cloudflare's
// cf-connecting-ip, which the caller can't set) keyed with the notify secret; the IP itself is never stored.
//
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'npm:@supabase/supabase-js@2';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};

function reply(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

let cachedSecret: string | null = null;
async function secret(): Promise<string | null> {
  if (cachedSecret) return cachedSecret;
  const { data, error } = await supabase.rpc('notify_shared_secret');
  if (error || typeof data !== 'string' || data.length < 32) return null;
  cachedSecret = data;
  return cachedSecret;
}

async function visitorKey(req: Request): Promise<string | null> {
  // cf-connecting-ip is set by Cloudflare in front of Supabase; fall back to the last X-Forwarded-For hop (added by
  // the proxy, not the client). Without either, everyone shares one bucket, which only makes the limit stricter.
  const forwarded = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const ip = req.headers.get('cf-connecting-ip') ?? forwarded[forwarded.length - 1] ?? 'unknown';
  const key = await secret();
  if (!key) return null;
  const enc = new TextEncoder();
  const hmac = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', hmac, enc.encode(`invite-preview:${ip}`)));
  return Array.from(sig.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Only this project's public group-covers files are passed on, sized for a small card. */
function coverUrl(raw: string | null): string | null {
  if (!raw) return null;
  const base = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/group-covers/`;
  if (!raw.startsWith(base)) return null;
  return `${Deno.env.get('SUPABASE_URL')}/storage/v1/render/image/public/group-covers/${raw.slice(base.length)}?width=640&height=360&resize=contain`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply(405, { status: 'method_not_allowed' });

  let code = '';
  try {
    const body = (await req.json()) as { code?: unknown };
    code = typeof body.code === 'string' ? body.code : '';
  } catch {
    return reply(400, { status: 'bad_request' });
  }
  // Same shape as the app's parseInviteCode: letters and digits, 6 to 12 after removing spaces and dashes.
  if (/[^A-Za-z0-9\s-]/.test(code)) return reply(200, { status: 'not_found' });
  const clean = code.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]{6,12}$/.test(clean)) return reply(200, { status: 'not_found' });

  const visitor = await visitorKey(req);
  if (!visitor) return reply(503, { status: 'unavailable' });

  const { data, error } = await supabase.rpc('invite_preview_service', { p_code: clean, p_visitor: visitor });
  if (error) return reply(503, { status: 'unavailable' });
  const row = (data as { status: string; name: string | null; sport: string | null; cover_image_url: string | null; approve_members: boolean | null }[] | null)?.[0];
  if (!row || row.status === 'not_found') return reply(200, { status: 'not_found' });
  if (row.status === 'rate_limited') return reply(429, { status: 'rate_limited' });
  return reply(200, {
    status: 'found',
    name: row.name,
    sport: row.sport,
    coverUrl: coverUrl(row.cover_image_url),
    approveMembers: row.approve_members === true,
  });
});
