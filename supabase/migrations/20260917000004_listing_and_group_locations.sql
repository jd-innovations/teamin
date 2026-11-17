-- Maps for marketplace listings and groups (events already have coordinates).
--
-- Listings are visible to every signed-in user, so they only ever store an
-- approximate point: a trigger rounds coordinates to 2 decimals (~1 km), no
-- matter what a client sends. The app shows it as an area, not a pin.
-- Groups store an exact home location (a field, gym or park), visible to members.

alter table public.listings
  add column latitude double precision check (latitude between -90 and 90),
  add column longitude double precision check (longitude between -180 and 180),
  add constraint listings_coords_together check ((latitude is null) = (longitude is null));

create or replace function app.round_listing_coords()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.latitude := round(new.latitude::numeric, 2);
  new.longitude := round(new.longitude::numeric, 2);
  return new;
end;
$$;

create trigger listings_round_coords before insert or update of latitude, longitude on public.listings
  for each row execute function app.round_listing_coords();

alter table public.groups
  add column location_name text not null default '' check (char_length(location_name) <= 200),
  add column latitude double precision check (latitude between -90 and 90),
  add column longitude double precision check (longitude between -180 and 180),
  add constraint groups_coords_together check ((latitude is null) = (longitude is null));

-- Same view as 20260917000002_blocks_and_reports.sql (block filter kept) with
-- the approximate coordinates appended.
create or replace view public.listing_cards
with (security_invoker = true)
as
  select l.id, l.seller_id, p.display_name as seller_name, p.avatar_url as seller_avatar_url,
         l.category_id, c.name as category_name, l.title, l.description, l.price_cents, l.condition,
         l.status, l.location_text, l.created_at, l.updated_at,
         (select i.storage_path from public.listing_images i where i.listing_id = l.id order by i.position limit 1) as cover_path,
         (select count(*) from public.listing_images i where i.listing_id = l.id) as image_count,
         l.latitude, l.longitude
  from public.listings l
  join public.profiles p on p.id = l.seller_id
  join public.listing_categories c on c.id = l.category_id
  where not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = l.seller_id);
