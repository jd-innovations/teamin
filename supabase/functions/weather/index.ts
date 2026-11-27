// Weather for signed-in members, from Apple WeatherKit (docs/weather-design.md).
//
// POST { lat, lon, tz } with the user's Supabase JWT (verify_jwt on). Coordinates are rounded to
// ~1 km before anything else: that's the cache key and all Apple sees. Answers come from
// public.weather_cache when fresher than 15 minutes; otherwise one WeatherKit call refreshes it.
// Uncached calls are limited per user (60 an hour) so nobody can drain the monthly quota.
//
// Secrets (Supabase function secrets): WEATHERKIT_TEAM_ID, WEATHERKIT_SERVICE_ID, WEATHERKIT_KEY_ID,
// WEATHERKIT_PRIVATE_KEY (the .p8 contents). The key never leaves this function.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { normalize, validInput, type WeatherReport, type WkResponse } from './normalize.ts';

const CACHE_MS = 15 * 60_000;
const USER_LIMIT_PER_HOUR = 60;
const LEGAL_URL = 'https://weatherkit.apple.com/legal-attribution.html';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// --- WeatherKit developer token (ES256 JWT), reused for up to 50 minutes per warm instance ---------

let token: { value: string; expires: number } | null = null;

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)));

async function developerToken(): Promise<string | null> {
  if (token && token.expires > Date.now()) return token.value;
  const teamId = Deno.env.get('WEATHERKIT_TEAM_ID')?.trim();
  const serviceId = Deno.env.get('WEATHERKIT_SERVICE_ID')?.trim();
  const keyId = Deno.env.get('WEATHERKIT_KEY_ID')?.trim();
  const pem = Deno.env.get('WEATHERKIT_PRIVATE_KEY');
  if (!teamId || !serviceId || !keyId || !pem) return null;

  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const signingInput = `${b64urlJson({ alg: 'ES256', kid: keyId, id: `${teamId}.${serviceId}` })}.${b64urlJson({ iss: teamId, iat: now, exp: now + 3600, sub: serviceId })}`;
  // WebCrypto returns the raw r||s signature, which is what JWS ES256 expects.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(signingInput)));
  token = { value: `${signingInput}.${b64url(sig)}`, expires: Date.now() + 50 * 60_000 };
  return token.value;
}

// --- Attribution (Apple requires the Apple Weather mark and a legal link wherever data shows) -------

let attribution: { logoLight: string | null; logoDark: string | null; serviceName: string; legalUrl: string } | null = null;

async function getAttribution() {
  if (attribution) return attribution;
  try {
    const res = await fetch('https://weatherkit.apple.com/attribution/en');
    const a = res.ok ? ((await res.json()) as Record<string, string>) : {};
    // Apple returns paths like "/assets/branding/en/…png"; resolve them on Apple's host only.
    const https = (v: unknown) =>
      typeof v !== 'string' ? null : v.startsWith('https://') ? v : /^\/[^/]/.test(v) ? `https://weatherkit.apple.com${v}` : null;
    attribution = {
      logoLight: https(a['logoLight@3x'] ?? a['logoLight@2x']),
      logoDark: https(a['logoDark@3x'] ?? a['logoDark@2x']),
      serviceName: typeof a.serviceName === 'string' ? a.serviceName : 'Apple Weather',
      legalUrl: https(a.legalPageURL) ?? LEGAL_URL,
    };
  } catch {
    attribution = { logoLight: null, logoDark: null, serviceName: 'Apple Weather', legalUrl: LEGAL_URL };
  }
  return attribution;
}

// --- Request -----------------------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // verify_jwt already rejected missing/invalid tokens; this resolves who is asking.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: userData } = await admin.auth.getUser(jwt);
  const userId = userData.user?.id;
  if (!userId) return json({ error: 'not_authenticated' }, 401);

  let body: { lat?: unknown; lon?: unknown; tz?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const input = validInput(body.lat, body.lon, body.tz);
  if (!input) return json({ error: 'bad_request' }, 400);

  const since = new Date(Date.now() - CACHE_MS).toISOString();
  const { data: cached } = await admin
    .from('weather_cache')
    .select('body')
    .eq('lat', input.lat)
    .eq('lon', input.lon)
    .eq('tz', input.tz)
    .gte('fetched_at', since)
    .maybeSingle();
  if (cached?.body) return json({ report: cached.body as WeatherReport, attribution: await getAttribution() });

  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await admin.from('weather_fetches').select('user_id', { count: 'exact', head: true }).eq('user_id', userId).gte('fetched_at', hourAgo);
  if ((count ?? 0) >= USER_LIMIT_PER_HOUR) return json({ error: 'rate_limited' }, 429);

  const devToken = await developerToken();
  if (!devToken) return json({ error: 'not_configured' }, 503);

  const hourlyEnd = new Date(Date.now() + 10 * 86_400_000).toISOString();
  const url =
    `https://weatherkit.apple.com/api/v1/weather/en/${input.lat}/${input.lon}` +
    `?dataSets=currentWeather,forecastHourly,forecastDaily&timezone=${encodeURIComponent(input.tz)}&hourlyEnd=${encodeURIComponent(hourlyEnd)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${devToken}` } });
  await admin.from('weather_fetches').insert({ user_id: userId });
  if (!res.ok) {
    // Apple's reason (e.g. {"reason":"NOT_ENABLED"}) is logged for us, never returned to clients.
    console.error('weatherkit', res.status, (await res.text().catch(() => '')).slice(0, 200));
    return json({ error: 'upstream' }, 502);
  }
  const report = normalize((await res.json()) as WkResponse, input.tz);
  if (!report) return json({ error: 'upstream' }, 502);

  await admin.from('weather_cache').upsert({ lat: input.lat, lon: input.lon, tz: input.tz, body: report, fetched_at: new Date().toISOString() });
  // Housekeeping: old cache rows and rate-limit rows aren't needed after a day.
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  await admin.from('weather_cache').delete().lt('fetched_at', dayAgo);
  await admin.from('weather_fetches').delete().lt('fetched_at', dayAgo);

  return json({ report, attribution: await getAttribution() });
});
