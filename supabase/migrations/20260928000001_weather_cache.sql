-- WeatherKit cache and per-user fetch log for the `weather` edge function (docs/weather-design.md).
-- Both are service-role only: RLS on with no policies, and no client privileges.

-- One row per rounded coordinate (~1 km) and time zone. No user ids here, so the cache is not a
-- record of where anyone was.
create table public.weather_cache (
  lat numeric(5, 2) not null,
  lon numeric(5, 2) not null,
  tz text not null,
  body jsonb not null,
  fetched_at timestamptz not null default now(),
  primary key (lat, lon, tz)
);

-- Rate limiting only: who fetched and when, deliberately without coordinates.
create table public.weather_fetches (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  fetched_at timestamptz not null default now()
);
create index weather_fetches_user_time on public.weather_fetches (user_id, fetched_at desc);

alter table public.weather_cache enable row level security;
alter table public.weather_fetches enable row level security;
revoke all on public.weather_cache from anon, authenticated;
revoke all on public.weather_fetches from anon, authenticated;
