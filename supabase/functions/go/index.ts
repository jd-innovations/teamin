// TeamIn `go` edge function: the Wallet's "Shop at <partner>" link (docs/wallet-shop-design.md).
//
// Public (deploy with verify_jwt off): jointeamin.com/go/<promo code id> is rewritten here by vercel.json. It counts
// the tap and redirects to the partner's affiliate link that an admin saved on the code. The id is the code's random
// UUID, not its text, so the link can't be used to test guesses at promo codes. Only links stored by admins are
// followed (no URL comes from the request), so this can't be used to redirect people to other sites. A code that has
// ended, been switched off or has no link gets a short page that points back to the Wallet.
//
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'npm:@supabase/supabase-js@2';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const ENDED = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offer ended · TeamIn</title></head>
<body style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:480px;margin:64px auto;padding:0 24px;color:#111;line-height:1.5">
<h1 style="font-size:24px">This offer isn't available</h1>
<p>It may have ended. Your other codes are in the Wallet in the TeamIn app.</p>
<p><a href="https://jointeamin.com/wallet" style="color:#111">Open your Wallet</a></p>
</body></html>`;

/** A stored link is used only if it's still a plain https URL (the database checks this too). */
function safeTarget(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  const id = new URL(req.url).searchParams.get('id') ?? '';
  let target: string | null = null;
  if (UUID.test(id)) {
    // HEAD requests (link previews, prefetchers) don't count as taps.
    if (req.method === 'HEAD') return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    const { data, error } = await supabase.rpc('promo_shop_target_service', { p_id: id });
    if (error) console.error('promo_shop_target_service failed', error.message);
    target = safeTarget(data);
  }
  if (!target) {
    return new Response(ENDED, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  return new Response(null, {
    status: 302,
    headers: { Location: target, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
});
