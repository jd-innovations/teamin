-- Messaging overhaul, stage 3 (docs/messaging-design.md): chats about a marketplace listing, listing
-- status lines in those chats, and price offers between buyer and seller. No payments.
--
-- A listing chat is a 'direct' conversation with listing_id set and direct_key
-- 'listing:{listing_id}:{buyer_id}', one per buyer and listing. Being 'direct' it inherits the
-- existing direct-chat block rules (no sending, hidden from the inbox) without changing the
-- conversations type check.

-- ---------------------------------------------------------------------------------------------
-- Listing chats
-- ---------------------------------------------------------------------------------------------

alter table public.conversations
  add column listing_id uuid references public.listings (id) on delete set null,
  add column buyer_id uuid references public.profiles (id) on delete set null,
  add constraint conversations_listing_is_direct check (listing_id is null or type = 'direct');

create index conversations_listing_idx on public.conversations (listing_id);
create index conversations_buyer_idx on public.conversations (buyer_id);

-- Opens (or returns) the caller's chat with the seller about a listing. Refuses the seller, listings
-- that aren't active, blocked pairs and banned accounts; at most 20 new listing chats a day.
create or replace function public.get_or_create_listing_conversation(p_listing_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.current_user_id();
  v_seller uuid;
  v_status public.listing_status;
  v_key text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select l.seller_id, l.status into v_seller, v_status from public.listings l where l.id = p_listing_id;
  if v_seller is null then
    raise exception 'listing_not_found' using errcode = 'P0002';
  end if;
  if v_seller = v_uid then
    raise exception 'own_listing' using errcode = '22023';
  end if;

  v_key := 'listing:' || p_listing_id::text || ':' || v_uid::text;
  select c.id into v_id from public.conversations c where c.direct_key = v_key;
  if v_id is not null then
    return v_id;
  end if;

  if v_status <> 'active' then
    raise exception 'listing_unavailable' using errcode = '22023';
  end if;
  if app.is_block_between(v_uid, v_seller) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and p.banned_at is not null) then
    raise exception 'banned' using errcode = '42501';
  end if;
  if (select count(*) from public.conversations c where c.buyer_id = v_uid and c.created_at > now() - interval '1 day') >= 20 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.conversations (type, direct_key, listing_id, buyer_id)
  values ('direct', v_key, p_listing_id, v_uid)
  returning id into v_id;
  insert into public.conversation_members (conversation_id, user_id) values (v_id, v_uid), (v_id, v_seller);
  return v_id;
end;
$$;

revoke execute on function public.get_or_create_listing_conversation(uuid) from public, anon;
grant execute on function public.get_or_create_listing_conversation(uuid) to authenticated;

-- The listing behind a chat, for its members only (a buyer can no longer read a sold listing row
-- directly, but should still see what the chat was about).
create or replace function app.conversation_listing(p_conversation_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', l.id, 'title', l.title, 'status', l.status, 'price_cents', l.price_cents, 'seller_id', l.seller_id,
    'cover_path', (select i.storage_path from public.listing_images i where i.listing_id = l.id order by i.position limit 1))
  from public.conversations c
  join public.listings l on l.id = c.listing_id
  where c.id = p_conversation_id and app.is_conversation_member(c.id);
$$;

revoke execute on function app.conversation_listing(uuid) from public, anon;
grant execute on function app.conversation_listing(uuid) to authenticated;

-- Same as 20260917000008 (block filter kept) with the listing appended.
create or replace view public.conversation_summaries
with (security_invoker = true)
as
  select c.id, c.type, c.group_id, g.name as group_name, c.created_at,
    (select max(m.created_at) from public.messages m
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)) as last_message_at,
    (select case when m.deleted_at is null then m.body else '' end from public.messages m
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)
      order by m.created_at desc limit 1) as last_message_body,
    (select p.display_name from public.messages m join public.profiles p on p.id = m.sender_id
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)
      order by m.created_at desc limit 1) as last_message_sender,
    (select count(*) from public.messages m
      join public.conversation_members me on me.conversation_id = c.id and me.user_id = app.current_user_id()
      where m.conversation_id = c.id and m.created_at > me.last_read_at and m.sender_id <> app.current_user_id()
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)) as unread_count,
    (select string_agg(p.display_name, ', ' order by p.display_name) from public.conversation_members cm
      join public.profiles p on p.id = cm.user_id
      where cm.conversation_id = c.id and cm.user_id <> app.current_user_id()) as other_member_names,
    case when c.type = 'direct' then
      (select cm.user_id from public.conversation_members cm where cm.conversation_id = c.id and cm.user_id <> app.current_user_id() limit 1)
    end as direct_other_user_id,
    (select m.sender_id from public.messages m
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)
      order by m.created_at desc limit 1) as last_message_sender_id,
    (select m.kind from public.messages m
      where m.conversation_id = c.id
        and not exists (select 1 from public.user_blocks b where b.blocker_id = app.current_user_id() and b.blocked_id = m.sender_id)
      order by m.created_at desc limit 1) as last_message_kind,
    coalesce((select me.muted from public.conversation_members me where me.conversation_id = c.id and me.user_id = app.current_user_id()), false) as muted,
    (select me.archived_at from public.conversation_members me where me.conversation_id = c.id and me.user_id = app.current_user_id()) as archived_at,
    c.buyer_id,
    case when c.listing_id is not null then app.conversation_listing(c.id) end as listing
  from public.conversations c
  left join public.groups g on g.id = c.group_id
  where not (c.type = 'direct' and exists (
    select 1 from public.conversation_members cm
    join public.user_blocks b on b.blocker_id = app.current_user_id() and b.blocked_id = cm.user_id
    where cm.conversation_id = c.id));

-- Only people's own messages count toward the 30-a-minute limit; server lines (listing status,
-- offers) have their own limits and must never make a seller's listing update fail.
create or replace function app.message_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  new.deleted_at := null;
  if new.kind in ('text', 'image', 'spot')
     and (select count(*) from public.messages m
          where m.sender_id = new.sender_id and m.kind in ('text', 'image', 'spot') and m.created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Offers
-- ---------------------------------------------------------------------------------------------

create type public.offer_status as enum ('pending', 'accepted', 'declined', 'withdrawn', 'countered', 'expired');

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  parent_id uuid references public.offers (id) on delete set null,
  amount_cents integer not null check (amount_cents between 1 and 100000000),
  status public.offer_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create unique index offers_one_pending_idx on public.offers (conversation_id) where status = 'pending';
create index offers_conversation_idx on public.offers (conversation_id);
create index offers_listing_idx on public.offers (listing_id);
create index offers_buyer_idx on public.offers (buyer_id);
create index offers_seller_idx on public.offers (seller_id);
create index offers_created_by_idx on public.offers (created_by);
create index offers_parent_idx on public.offers (parent_id);

alter table public.offers enable row level security;

-- Readable by the two people involved (and admins). Written only through the RPCs below.
create policy "buyer and seller read their offers" on public.offers
  for select to authenticated
  using (app.current_user_id() in (buyer_id, seller_id) or app.is_admin());

revoke all on public.offers from anon;
revoke insert, update, delete on public.offers from authenticated;

create or replace function app.format_cents(p_cents integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select '$' || case when p_cents % 100 = 0 then to_char(p_cents / 100, 'FM999,999,999') else to_char(p_cents / 100.0, 'FM999,999,990.00') end;
$$;

-- Writes the chat line for an offer transition (as the person who acted).
create or replace function app.offer_line(p_offer public.offers, p_actor uuid, p_action text, p_body text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.messages (conversation_id, sender_id, body, kind, meta)
  values (p_offer.conversation_id, p_actor, p_body, 'offer_event',
          jsonb_build_object('offer_id', p_offer.id, 'action', p_action, 'amount_cents', p_offer.amount_cents));
$$;

-- Buyer makes an offer in a listing chat. One pending offer per chat; 10 offers a day per chat.
create or replace function public.make_offer(p_conversation_id uuid, p_amount_cents integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.current_user_id();
  c public.conversations;
  l public.listings;
  o public.offers;
begin
  select * into c from public.conversations where id = p_conversation_id;
  if c.id is null or c.listing_id is null or c.buyer_id is distinct from v_uid then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into l from public.listings where id = c.listing_id;
  if l.status <> 'active' then
    raise exception 'listing_unavailable' using errcode = '22023';
  end if;
  if app.is_block_between(v_uid, l.seller_id) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 100000000 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if exists (select 1 from public.offers where conversation_id = c.id and status = 'pending') then
    raise exception 'offer_pending' using errcode = '23505';
  end if;
  if (select count(*) from public.offers where conversation_id = c.id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.offers (conversation_id, listing_id, buyer_id, seller_id, created_by, amount_cents)
  values (c.id, l.id, v_uid, l.seller_id, v_uid, p_amount_cents)
  returning * into o;
  perform app.offer_line(o, v_uid, 'made', 'Offered ' || app.format_cents(p_amount_cents));
  return o.id;
end;
$$;

-- The party who must respond to a pending offer: accept, decline, or counter with a new amount.
-- Its creator may withdraw it.
create or replace function public.respond_to_offer(p_offer_id uuid, p_action text, p_amount_cents integer default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := app.current_user_id();
  o public.offers;
  n public.offers;
  v_status public.listing_status;
begin
  select * into o from public.offers where id = p_offer_id for update;
  if o.id is null or v_uid is null or v_uid not in (o.buyer_id, o.seller_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if o.status <> 'pending' then
    raise exception 'offer_closed' using errcode = '22023';
  end if;

  if p_action = 'withdraw' then
    if v_uid <> o.created_by then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    update public.offers set status = 'withdrawn', responded_at = now() where id = o.id returning * into o;
    perform app.offer_line(o, v_uid, 'withdrawn', 'Withdrew the ' || app.format_cents(o.amount_cents) || ' offer');
    return o.id;
  end if;

  -- Accept, decline and counter belong to the person the offer was made to.
  if v_uid = o.created_by then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if app.is_block_between(o.buyer_id, o.seller_id) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;
  select l.status into v_status from public.listings l where l.id = o.listing_id;

  if p_action = 'decline' then
    update public.offers set status = 'declined', responded_at = now() where id = o.id returning * into o;
    perform app.offer_line(o, v_uid, 'declined', 'Declined the ' || app.format_cents(o.amount_cents) || ' offer');
    return o.id;
  end if;

  if v_status <> 'active' then
    raise exception 'listing_unavailable' using errcode = '22023';
  end if;

  if p_action = 'accept' then
    update public.offers set status = 'accepted', responded_at = now() where id = o.id returning * into o;
    perform app.offer_line(o, v_uid, 'accepted', 'Accepted the ' || app.format_cents(o.amount_cents) || ' offer');
    return o.id;
  end if;

  if p_action = 'counter' then
    if p_amount_cents is null or p_amount_cents not between 1 and 100000000 then
      raise exception 'invalid_amount' using errcode = '22023';
    end if;
    update public.offers set status = 'countered', responded_at = now() where id = o.id;
    insert into public.offers (conversation_id, listing_id, buyer_id, seller_id, created_by, parent_id, amount_cents)
    values (o.conversation_id, o.listing_id, o.buyer_id, o.seller_id, v_uid, o.id, p_amount_cents)
    returning * into n;
    perform app.offer_line(n, v_uid, 'countered', 'Countered with ' || app.format_cents(p_amount_cents));
    return n.id;
  end if;

  raise exception 'invalid_action' using errcode = '22023';
end;
$$;

revoke execute on function public.make_offer(uuid, integer), public.respond_to_offer(uuid, text, integer) from public, anon;
grant execute on function public.make_offer(uuid, integer), public.respond_to_offer(uuid, text, integer) to authenticated;
revoke execute on function app.offer_line(public.offers, uuid, text, text), app.format_cents(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Listing status lines: a status change writes one line into each chat about the listing (skipping
-- blocked pairs) and closes pending offers when the listing is sold or removed.
-- ---------------------------------------------------------------------------------------------

create or replace function app.listing_status_lines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := case new.status
    when 'sold' then 'This listing was marked sold'
    when 'removed' then 'This listing was removed'
    else 'This listing is available again' end;
begin
  insert into public.messages (conversation_id, sender_id, body, kind, meta)
  select c.id, new.seller_id, v_body, 'system', jsonb_build_object('listing_id', new.id, 'status', new.status)
  from public.conversations c
  where c.listing_id = new.id
    and c.buyer_id is not null
    and not app.is_block_between(c.buyer_id, new.seller_id);

  if new.status in ('sold', 'removed') then
    update public.offers set status = 'expired', responded_at = now() where listing_id = new.id and status = 'pending';
  end if;
  return null;
end;
$$;

create trigger listings_status_lines after update of status on public.listings
  for each row when (old.status is distinct from new.status)
  execute function app.listing_status_lines();

revoke execute on function app.listing_status_lines(), app.conversation_listing(uuid) from public, anon;
