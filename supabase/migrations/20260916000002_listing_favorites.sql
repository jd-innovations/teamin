-- Marketplace favorites: a user can save a listing without contacting the
-- seller. Purely personal bookmarking, no notification to the seller.

create table public.listing_favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create index listing_favorites_listing_idx on public.listing_favorites(listing_id);

alter table public.listing_favorites enable row level security;

create policy "users manage their own favorites"
  on public.listing_favorites for all
  using (user_id = app.current_user_id())
  with check (user_id = app.current_user_id());
