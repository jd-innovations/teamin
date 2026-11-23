// Team Joined `calendar` edge function: a private calendar subscription feed.
//
// GET /functions/v1/calendar?t=<token>. Public (calendar apps can't sign in), so JWT verification
// is off for this function. The token is a 43-character random secret; only its SHA-256 is
// stored, and calendar_feed_user() (service role only) resolves it to a user who isn't banned.
// The feed lists events from that user's groups, 30 days back to a year ahead. Unknown tokens get
// 404 with no detail. Resetting the link in the app replaces the hash, which revokes the old link.
// See docs/team-tools-design.md, feature 5.
//
// Deploy: supabase functions deploy calendar --no-verify-jwt   (or the Supabase MCP, verify_jwt off)
// Env (provided automatically): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'npm:@supabase/supabase-js@2';

import { buildCalendar, type IcsEvent } from './ics.ts';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const DAY = 86_400_000;

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

  const token = new URL(req.url).searchParams.get('t') ?? '';
  if (!TOKEN.test(token)) return notFound();

  try {
    const { data: userId, error } = await supabase.rpc('calendar_feed_user', { p_token: token });
    if (error || typeof userId !== 'string') return notFound();

    const { data: memberships } = await supabase.from('group_members').select('group_id, groups(name)').eq('user_id', userId);
    const groups = new Map<string, string>(
      ((memberships as { group_id: string; groups: { name: string } | null }[] | null) ?? []).map((m) => [m.group_id, m.groups?.name ?? 'Group']),
    );

    let events: IcsEvent[] = [];
    if (groups.size > 0) {
      const now = Date.now();
      const { data } = await supabase
        .from('events')
        .select('id, group_id, title, kind, starts_at, ends_at, location_name, address, notes, latitude, longitude')
        .in('group_id', [...groups.keys()])
        .gte('starts_at', new Date(now - 30 * DAY).toISOString())
        .lte('starts_at', new Date(now + 366 * DAY).toISOString())
        .order('starts_at')
        .limit(1000);
      events = (
        (data as {
          id: string;
          group_id: string;
          title: string;
          kind: string;
          starts_at: string;
          ends_at: string | null;
          location_name: string;
          address: string;
          notes: string;
          latitude: number | null;
          longitude: number | null;
        }[] | null) ?? []
      ).map((e) => ({
        id: e.id,
        title: e.title,
        groupName: groups.get(e.group_id) ?? 'Group',
        kind: e.kind,
        startsAt: e.starts_at,
        endsAt: e.ends_at,
        locationName: e.location_name,
        address: e.address,
        notes: e.notes,
        latitude: e.latitude,
        longitude: e.longitude,
      }));
    }

    return new Response(req.method === 'HEAD' ? null : buildCalendar(events), {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="team-joined.ics"',
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error('calendar feed failed', e);
    return new Response('Internal error', { status: 500 });
  }
});
