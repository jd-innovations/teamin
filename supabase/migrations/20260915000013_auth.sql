-- Phase 8: real auth. The mock-user fallback is removed so every policy is a
-- true auth.uid() check; profiles are created from auth.users; settings move
-- to a per-user row.

-- 1. Tighten the single auth placeholder. No JWT → null → every policy denies.
create or replace function app.current_user_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select auth.uid();
$$;

-- 2. Profile bootstrap from Supabase Auth. Sign in with Apple provides
--    full_name (first sign-in only) and email in raw_user_meta_data.
create or replace function app.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'New member'
  );
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, left(v_name, 80), new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_auth_user();

-- 3. Per-user settings (theme, font scale), replacing local-only storage.
create table public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  font_scale text not null default 'default' check (font_scale in ('default', 'large', 'extraLarge')),
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy "users manage their own settings"
  on public.user_settings for all
  using (user_id = app.current_user_id())
  with check (user_id = app.current_user_id());

-- 4. Profile self-service: users can read everyone (unchanged) and insert their own
--    row if the trigger somehow did not (e.g. users created before this migration).
create policy "users can create their own profile"
  on public.profiles for insert
  with check (id = app.current_user_id());

-- 5. Client-facing helper for the current profile (role, ban state) in one call.
create or replace function public.current_profile()
returns table (id uuid, display_name text, avatar_url text, role public.app_role, banned_at timestamptz)
language sql
stable
security invoker
set search_path = public
as $$
  select p.id, p.display_name, p.avatar_url, p.role, p.banned_at
  from public.profiles p
  where p.id = app.current_user_id();
$$;

grant execute on function public.current_profile() to authenticated;
