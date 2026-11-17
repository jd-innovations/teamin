-- Listing lifecycle, part 2 (decided 2026-11-17): listings expire after 30 days unless renewed, with a
-- reminder push 7 days before; sellers can mark an item pending (stays in browse with a badge) or sold
-- (optionally to one of the buyers who messaged); every change posts a line into each chat about the
-- listing, and chats stay open afterwards.
--
-- Status, expiry and buyer are written only by set_listing_status() and the hourly lifecycle job.
-- Sellers keep column-level UPDATE on the descriptive fields only.

alter table public.listings
  add column expires_at timestamptz,
  add column renew_count integer not null default 0,
  add column expiry_reminded_at timestamptz,
  add column sold_to uuid references public.profiles (id) on delete set null,
  add column status_changed_at timestamptz not null default now();

update public.listings set expires_at = now() + interval '30 days' where expires_at is null;

alter table public.listings
  alter column expires_at set default now() + interval '30 days',
  alter column expires_at set not null;

create index listings_expiry_idx on public.listings (expires_at) where status in ('active', 'pending');
create index listings_sold_to_idx on public.listings (sold_to);

-- Clients may only write the descriptive columns. Defaults fill status and expiry on insert.
revoke insert, update on public.listings from anon, authenticated;
grant insert (seller_id, category_id, title, description, price_cents, condition, location_text, latitude, longitude)
  on public.listings to authenticated;
grant update (category_id, title, description, price_cents, condition, location_text, latitude, longitude)
  on public.listings to authenticated;

-- Pending listings stay visible to everyone, like active ones.
alter policy "active listings are public, sellers see their own" on public.listings
  using (status in ('active', 'pending') or seller_id = app.current_user_id());
alter policy "images visible with their listing" on public.listing_images
  using (exists (select 1 from public.listings l
                 where l.id = listing_images.listing_id
                   and (l.status in ('active', 'pending') or l.seller_id = app.current_user_id())));

-- ---------------------------------------------------------------------------------------------
-- The one way to change a listing's status.
--   pending    active -> pending
--   available  pending -> active
--   sold       active | pending -> sold; p_buyer_id optional, must have a chat about this listing
--   renew      fresh 30 days. active | pending within 7 days of expiry, or expired | sold (relist).
--              At most 5 renewals; after that the seller posts a new listing.
--   remove     anything -> removed
--   restore    admins only: removed -> active
-- ---------------------------------------------------------------------------------------------
create or replace function public.set_listing_status(p_listing_id uuid, p_action text, p_buyer_id uuid default null)
returns public.listing_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.current_user_id();
  v_admin boolean := app.is_admin();
  l public.listings;
begin
  select * into l from public.listings where id = p_listing_id for update;
  if l.id is null or v_uid is null or (l.seller_id <> v_uid and not v_admin) then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  if not v_admin and exists (select 1 from public.profiles where id = v_uid and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;

  if p_action = 'pending' then
    if l.status <> 'active' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    update public.listings set status = 'pending', status_changed_at = now() where id = l.id;
    return 'pending';

  elsif p_action = 'available' then
    if l.status <> 'pending' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    update public.listings set status = 'active', status_changed_at = now() where id = l.id;
    return 'active';

  elsif p_action = 'sold' then
    if l.status not in ('active', 'pending') then raise exception 'invalid_transition' using errcode = '22023'; end if;
    if p_buyer_id is not null and not exists (
      select 1 from public.conversations c where c.listing_id = l.id and c.buyer_id = p_buyer_id
    ) then
      raise exception 'invalid_buyer' using errcode = '22023';
    end if;
    update public.listings set status = 'sold', sold_to = p_buyer_id, status_changed_at = now() where id = l.id;
    return 'sold';

  elsif p_action = 'renew' then
    if l.status = 'removed' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    if l.status in ('active', 'pending') and l.expires_at > now() + interval '7 days' then
      raise exception 'too_early_to_renew' using errcode = '22023';
    end if;
    if l.renew_count >= 5 and not v_admin then
      raise exception 'renew_limit' using errcode = 'P0010';
    end if;
    update public.listings
      set status = case when l.status = 'pending' then 'pending'::public.listing_status else 'active'::public.listing_status end,
          expires_at = now() + interval '30 days',
          renew_count = l.renew_count + 1,
          expiry_reminded_at = null,
          sold_to = null,
          status_changed_at = case when l.status in ('expired', 'sold') then now() else l.status_changed_at end
      where id = l.id;
    return case when l.status = 'pending' then 'pending'::public.listing_status else 'active'::public.listing_status end;

  elsif p_action = 'remove' then
    if l.status <> 'removed' then
      update public.listings set status = 'removed', status_changed_at = now() where id = l.id;
    end if;
    return 'removed';

  elsif p_action = 'restore' then
    if not v_admin then raise exception 'not_admin' using errcode = '42501'; end if;
    if l.status <> 'removed' then raise exception 'invalid_transition' using errcode = '22023'; end if;
    update public.listings
      set status = 'active', status_changed_at = now(), expires_at = greatest(l.expires_at, now() + interval '7 days'),
          expiry_reminded_at = null
      where id = l.id;
    return 'active';
  end if;

  raise exception 'invalid_action' using errcode = '22023';
end;
$$;

revoke execute on function public.set_listing_status(uuid, text, uuid) from public, anon;
grant execute on function public.set_listing_status(uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Chat lines for every status change. meta.status lets the app word the line for each reader;
-- meta.to_buyer marks the chat with the person it sold to. Pending offers close when the listing
-- is sold, removed or expires.
-- ---------------------------------------------------------------------------------------------
create or replace function app.listing_status_lines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buyer_name text := (select p.display_name from public.profiles p where p.id = new.sold_to);
begin
  insert into public.messages (conversation_id, sender_id, body, kind, meta)
  select c.id, new.seller_id,
    case new.status
      when 'pending' then 'The seller marked this as pending'
      when 'sold' then case when new.sold_to is not null and c.buyer_id = new.sold_to then 'Sold to ' || coalesce(v_buyer_name, 'you') else 'This item sold' end
      when 'removed' then 'This listing was removed'
      when 'expired' then 'This listing expired'
      else case when old.status = 'pending' then 'This item is available again' else 'This listing is available again' end
    end,
    'system',
    jsonb_build_object('listing_id', new.id, 'status', new.status,
                       'to_buyer', new.status = 'sold' and new.sold_to is not null and c.buyer_id = new.sold_to)
  from public.conversations c
  where c.listing_id = new.id
    and c.buyer_id is not null
    and not app.is_block_between(c.buyer_id, new.seller_id);

  if new.status in ('sold', 'removed', 'expired') then
    update public.offers set status = 'expired', responded_at = now() where listing_id = new.id and status = 'pending';
  end if;
  return null;
end;
$$;

-- The chat strip: status, expiry, and whether this chat's buyer is the one it sold to (no ids of
-- other buyers leak into a chat).
create or replace function app.conversation_listing(p_conversation_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id, 'title', l.title, 'status', l.status, 'price_cents', l.price_cents, 'seller_id', l.seller_id,
    'cover_path', (select i.storage_path from public.listing_images i where i.listing_id = l.id order by i.position limit 1),
    'expires_at', l.expires_at,
    'sold_to_buyer', l.status = 'sold' and l.sold_to is not null and l.sold_to = c.buyer_id)
  from public.conversations c
  join public.listings l on l.id = c.listing_id
  where c.id = p_conversation_id and app.is_conversation_member(c.id);
$$;

-- Same columns and block filter, with the lifecycle fields appended.
create or replace view public.listing_cards
with (security_invoker = true)
as
  select l.id, l.seller_id, p.display_name as seller_name, p.avatar_url as seller_avatar_url,
         l.category_id, c.name as category_name, l.title, l.description, l.price_cents, l.condition,
         l.status, l.location_text, l.created_at, l.updated_at,
         (select i.storage_path from public.listing_images i where i.listing_id = l.id order by i.position limit 1) as cover_path,
         (select count(*) from public.listing_images i where i.listing_id = l.id) as image_count,
         l.latitude, l.longitude,
         l.expires_at, l.renew_count, l.status_changed_at,
         case when l.seller_id = app.current_user_id() or app.is_admin() then l.sold_to end as sold_to
  from public.listings l
  join public.profiles p on p.id = l.seller_id
  join public.listing_categories c on c.id = l.category_id
  where not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = l.seller_id);

-- ---------------------------------------------------------------------------------------------
-- Hourly job: expire listings past their date, and remind sellers 7 days ahead (push via notify).
-- ---------------------------------------------------------------------------------------------
create extension if not exists pg_cron;

create or replace function app.listing_lifecycle_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  update public.listings set status = 'expired', status_changed_at = now()
    where status in ('active', 'pending') and expires_at <= now();

  for v_id in
    update public.listings set expiry_reminded_at = now()
      where status in ('active', 'pending') and expiry_reminded_at is null and expires_at <= now() + interval '7 days'
      returning id
  loop
    perform app.notify('listing_expiring', jsonb_build_object('id', v_id));
  end loop;
end;
$$;

revoke execute on function app.listing_lifecycle_tick() from public, anon, authenticated;

select cron.schedule('listing-lifecycle', '7 * * * *', 'select app.listing_lifecycle_tick()');
