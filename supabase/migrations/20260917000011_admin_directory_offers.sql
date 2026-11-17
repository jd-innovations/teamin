-- Admin coverage for the directory and marketplace offers.
--
-- Directory: admins can hide a person from search without banning them. The hide lives in its own
-- table (not on directory_profiles) so the owner can't clear it by editing or deleting and recreating
-- their entry. The owner can read their own row to see that they were hidden and why; only
-- admin_set_directory_hidden() writes it. Admins get a read view of entries without coordinates.
--
-- Offers: a read-only admin view. Offers stay writable only through the buyer/seller RPCs.

create table public.directory_moderation (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  hidden_at timestamptz,
  reason text not null default '' check (char_length(reason) <= 300),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create index directory_moderation_updated_by_idx on public.directory_moderation (updated_by);

alter table public.directory_moderation enable row level security;

create policy "owners and admins read directory moderation" on public.directory_moderation
  for select to authenticated using (user_id = app.current_user_id() or app.is_admin());

revoke all on public.directory_moderation from anon;
revoke insert, update, delete on public.directory_moderation from authenticated;

create policy "admins read directory profiles" on public.directory_profiles
  for select to authenticated using (app.is_admin());

create or replace function public.admin_set_directory_hidden(p_user_id uuid, p_hidden boolean, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  insert into public.directory_moderation (user_id, hidden_at, reason, updated_by, updated_at)
  values (p_user_id, case when p_hidden then now() end, left(btrim(coalesce(p_reason, '')), 300), app.current_user_id(), now())
  on conflict (user_id) do update
    set hidden_at = case when p_hidden then coalesce(public.directory_moderation.hidden_at, now()) end,
        reason = excluded.reason,
        updated_by = excluded.updated_by,
        updated_at = now();
end;
$$;

revoke execute on function public.admin_set_directory_hidden(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_directory_hidden(uuid, boolean, text) to authenticated;

create or replace view public.admin_directory
with (security_invoker = true)
as
  select d.user_id, p.display_name, p.avatar_url, p.banned_at, d.listed, d.adult_confirmed_at, d.role, d.bio,
         d.area_name, d.sports, d.updated_at, m.hidden_at, coalesce(m.reason, '') as hidden_reason,
         (select count(*) from public.content_reports r
           where r.reported_user_id = d.user_id and r.target_type = 'user' and r.status = 'open') as open_reports
  from public.directory_profiles d
  join public.profiles p on p.id = d.user_id
  left join public.directory_moderation m on m.user_id = d.user_id
  where app.is_admin();

create or replace view public.admin_offers
with (security_invoker = true)
as
  select o.id, o.conversation_id, o.listing_id, l.title as listing_title, l.status as listing_status,
         o.buyer_id, b.display_name as buyer_name, o.seller_id, s.display_name as seller_name,
         case when o.created_by = o.buyer_id then 'buyer' else 'seller' end as made_by,
         o.amount_cents, l.price_cents as asking_cents, o.status, o.created_at, o.responded_at
  from public.offers o
  join public.listings l on l.id = o.listing_id
  join public.profiles b on b.id = o.buyer_id
  join public.profiles s on s.id = o.seller_id
  where app.is_admin();

-- Search skips hidden entries. Same signature, so grants are kept; restated below anyway.
create or replace function public.search_directory(
  p_query text default null,
  p_sport text default null,
  p_skill text default null,
  p_role text default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_max_km double precision default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  role text,
  bio text,
  area_name text,
  latitude double precision,
  longitude double precision,
  sports jsonb,
  distance_km numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select app.current_user_id() as id),
  base as (
    select d.user_id, p.display_name, p.avatar_url, d.role, d.bio, d.area_name, d.latitude, d.longitude, d.sports,
      case when p_latitude is not null and p_longitude is not null and d.latitude is not null then
        round((6371 * 2 * asin(sqrt(
          power(sin(radians(d.latitude - round(p_latitude::numeric, 2)::float8) / 2), 2) +
          cos(radians(round(p_latitude::numeric, 2)::float8)) * cos(radians(d.latitude)) *
          power(sin(radians(d.longitude - round(p_longitude::numeric, 2)::float8) / 2), 2))))::numeric, 1)
      end as distance_km
    from public.directory_profiles d
    join public.profiles p on p.id = d.user_id
    cross join me
    where me.id is not null
      and d.listed
      and d.adult_confirmed_at is not null
      and p.banned_at is null
      and d.user_id <> me.id
      and not app.is_block_between(me.id, d.user_id)
      and not exists (select 1 from public.directory_moderation m where m.user_id = d.user_id and m.hidden_at is not null)
      and (p_query is null or btrim(p_query) = ''
           or p.display_name ilike '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%')
      and (p_role is null or d.role = p_role)
      and (p_sport is null or d.sports @> jsonb_build_array(
            case when p_skill is null then jsonb_build_object('sport', p_sport)
                 else jsonb_build_object('sport', p_sport, 'skill', p_skill) end))
      and (p_sport is not null or p_skill is null or exists (
            select 1 from jsonb_array_elements(d.sports) s where s ->> 'skill' = p_skill))
  )
  select * from base
  where p_max_km is null or (distance_km is not null and distance_km <= p_max_km)
  order by distance_km nulls last, display_name
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.search_directory(text, text, text, text, double precision, double precision, double precision, integer, integer) from public, anon;
grant execute on function public.search_directory(text, text, text, text, double precision, double precision, double precision, integer, integer) to authenticated;
