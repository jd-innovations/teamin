// TeamIn `delete-account` edge function (docs/account-deletion-design.md).
//
// POST with the user's JWT (verify_jwt on). Body {} deletes the caller's own account; body
// { user_id } deletes another account, only when the caller is a site admin.
// 1. find the account's files (database rows + its avatar and listing-photo folders)
// 2. remove them through the Storage API (SQL can't delete storage objects)
// 3. erase_account_service(): the database rows and the sign-in, in one transaction
// Files go first: if removing them fails, nothing else has changed and the person can retry.
//
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKETS = new Set(['avatars', 'listing-images', 'chat-images', 'group-files', 'group-covers']);

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** The `aal` claim of a JWT that auth.getUser() has already verified. */
function jwtAal(jwt: string): string {
  try {
    const part = jwt.split('.')[1] ?? '';
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')));
    return typeof payload.aal === 'string' ? payload.aal : '';
  } catch {
    return '';
  }
}

/** Every file path under a folder (one level of subfolders, as in listing-images/<uid>/<listing>/). */
async function listFolder(client: SupabaseClient, bucket: string, folder: string): Promise<string[]> {
  const paths: string[] = [];
  const { data, error } = await client.storage.from(bucket).list(folder, { limit: 1000 });
  if (error) throw error;
  for (const entry of data ?? []) {
    const full = `${folder}/${entry.name}`;
    if (entry.id) {
      paths.push(full);
    } else {
      // No id: a folder. Listing photos sit one level down.
      const { data: inner, error: innerError } = await client.storage.from(bucket).list(full, { limit: 1000 });
      if (innerError) throw innerError;
      for (const f of inner ?? []) if (f.id) paths.push(`${full}/${f.name}`);
    }
  }
  return paths;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who } = await admin.auth.getUser(jwt);
  const callerId = who.user?.id;
  if (!callerId) return json({ error: 'not_authenticated' }, 401);

  let body: { user_id?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  // Whose account: your own, or someone else's only if you're a site admin.
  let target = callerId;
  if (body.user_id !== undefined && body.user_id !== callerId) {
    if (typeof body.user_id !== 'string' || !UUID.test(body.user_id)) return json({ error: 'bad_request' }, 400);
    const { data: me } = await admin.from('profiles').select('role, banned_at, display_name').eq('id', callerId).maybeSingle();
    const caller = me as { role: string; banned_at: string | null; display_name: string } | null;
    if (!caller || caller.role !== 'admin' || caller.banned_at) return json({ error: 'forbidden' }, 403);
    // Same two-step rule as the database (docs/admin-foundation-design.md).
    const { data: setting } = await admin.from('app_settings').select('value').eq('key', 'admin_mfa_required').maybeSingle();
    if ((setting as { value: unknown } | null)?.value === true && jwtAal(jwt) !== 'aal2') return json({ error: 'forbidden' }, 403);
    target = body.user_id;
    // Activity log entry (the erase runs as the service role, so no trigger can name the admin).
    const { data: victim } = await admin.from('profiles').select('display_name, role').eq('id', target).maybeSingle();
    await admin.from('admin_activity').insert({
      actor_id: callerId,
      actor_name: caller.display_name,
      actor_role: caller.role,
      action: 'delete',
      table_name: 'accounts',
      record_id: target,
      before: victim ?? null,
      after: null,
    });
  }

  try {
    // 1. Files.
    const { data: rows, error: pathsError } = await admin.rpc('account_file_paths', { p_user: target });
    if (pathsError) throw pathsError;
    const byBucket = new Map<string, Set<string>>();
    const add = (bucket: string, path: string | null | undefined) => {
      if (!path || !BUCKETS.has(bucket) || path.includes('..')) return;
      if (!byBucket.has(bucket)) byBucket.set(bucket, new Set());
      byBucket.get(bucket)!.add(path);
    };
    for (const r of (rows as { bucket: string; path: string | null }[] | null) ?? []) add(r.bucket, r.path);
    for (const p of await listFolder(admin, 'avatars', target)) add('avatars', p);
    for (const p of await listFolder(admin, 'listing-images', target)) add('listing-images', p);

    // 2. Remove them (100 per call).
    let removed = 0;
    for (const [bucket, set] of byBucket) {
      const paths = [...set];
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
        if (error) throw error;
        removed += Math.min(100, paths.length - i);
      }
    }

    // 3. Database rows and sign-in.
    const { error: eraseError } = await admin.rpc('erase_account_service', { p_user: target });
    if (eraseError) throw eraseError;

    return json({ ok: true, removed_files: removed });
  } catch (e) {
    console.error('delete-account failed', e instanceof Error ? e.message : e);
    return json({ error: 'failed' }, 500);
  }
});
