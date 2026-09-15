-- Phase 5: C2C marketplace. Sports equipment only at launch; sub-categories seeded here.
-- No payments: listings surface a way to contact the seller (a direct message).

create table public.listing_categories (
  id text primary key,                 -- slug, e.g. 'soccer'
  name text not null,
  sort_order integer not null default 0
);

insert into public.listing_categories (id, name, sort_order) values
  ('soccer', 'Soccer', 10),
  ('basketball', 'Basketball', 20),
  ('baseball-softball', 'Baseball & Softball', 30),
  ('football', 'Football', 40),
  ('hockey', 'Hockey', 50),
  ('lacrosse', 'Lacrosse', 60),
  ('volleyball', 'Volleyball', 70),
  ('tennis-racquet', 'Tennis & Racquet', 80),
  ('swimming', 'Swimming', 90),
  ('running-track', 'Running & Track', 100),
  ('cycling', 'Cycling', 110),
  ('fitness', 'Fitness & Training', 120),
  ('other', 'Other equipment', 999)
on conflict (id) do nothing;

create type public.listing_condition as enum ('new', 'like_new', 'good', 'fair');
create type public.listing_status as enum ('active', 'sold', 'removed');

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id),
  category_id text not null references public.listing_categories(id),
  title text not null check (char_length(title) between 3 and 100),
  description text not null default '' check (char_length(description) <= 2000),
  price_cents integer not null check (price_cents >= 0 and price_cents <= 100000000),
  condition public.listing_condition not null,
  status public.listing_status not null default 'active',
  location_text text not null default '' check (char_length(location_text) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))) stored
);

create index listings_status_created_idx on public.listings(status, created_at desc);
create index listings_category_idx on public.listings(category_id);
create index listings_seller_idx on public.listings(seller_id);
create index listings_search_idx on public.listings using gin(search);

create table public.listing_images (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  -- Object path inside the listing-images bucket: "<seller_id>/<listing_id>/<file>".
  storage_path text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (listing_id, position)
);

create or replace function app.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger listings_touch_updated_at
  before update on public.listings
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: the marketplace is open C2C, not group-scoped. Everyone can browse
-- active listings; sellers manage their own; removals also come from the
-- admin dashboard in Phase 6.5 via an admin policy added then.
-- ---------------------------------------------------------------------------
alter table public.listing_categories enable row level security;
alter table public.listings enable row level security;
alter table public.listing_images enable row level security;

create policy "categories are public"
  on public.listing_categories for select
  using (true);

create policy "active listings are public, sellers see their own"
  on public.listings for select
  using (status = 'active' or seller_id = app.current_user_id());

create policy "users create listings as themselves"
  on public.listings for insert
  with check (seller_id = app.current_user_id());

create policy "sellers update their own listings"
  on public.listings for update
  using (seller_id = app.current_user_id())
  with check (seller_id = app.current_user_id());

create policy "images visible with their listing"
  on public.listing_images for select
  using (exists (select 1 from public.listings l where l.id = listing_id and (l.status = 'active' or l.seller_id = app.current_user_id())));

create policy "sellers add images to their listings"
  on public.listing_images for insert
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = app.current_user_id()));

create policy "sellers remove images from their listings"
  on public.listing_images for delete
  using (exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = app.current_user_id()));

-- ---------------------------------------------------------------------------
-- Storage: public-read bucket for listing photos; uploads scoped to a folder
-- named after the uploader's id.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-images', 'listing-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "listing images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'listing-images');

create policy "users upload listing images into their own folder"
  on storage.objects for insert
  with check (bucket_id = 'listing-images' and (storage.foldername(name))[1] = app.current_user_id()::text);

create policy "users delete their own listing images"
  on storage.objects for delete
  using (bucket_id = 'listing-images' and (storage.foldername(name))[1] = app.current_user_id()::text);

-- ---------------------------------------------------------------------------
-- Client view: listing + seller name + first image path.
-- ---------------------------------------------------------------------------
create view public.listing_cards
with (security_invoker = true)
as
  select l.id, l.seller_id, p.display_name as seller_name, p.avatar_url as seller_avatar_url,
         l.category_id, c.name as category_name, l.title, l.description, l.price_cents, l.condition,
         l.status, l.location_text, l.created_at, l.updated_at,
         (select i.storage_path from public.listing_images i where i.listing_id = l.id order by i.position limit 1) as cover_path,
         (select count(*) from public.listing_images i where i.listing_id = l.id) as image_count
  from public.listings l
  join public.profiles p on p.id = l.seller_id
  join public.listing_categories c on c.id = l.category_id;
