-- Editing listings. Sellers already hold column-level UPDATE on the descriptive fields
-- (20260917000013); this adds two rules:
--   1. Sold and removed listings can't be edited (admins excepted). Active, pending and expired can.
--   2. A price change on an active or pending listing posts a line into each chat about it, at most
--      one per chat every 10 minutes so repeated edits can't flood buyers with pushes. The chat strip
--      always shows the live price.

create or replace function app.listing_before_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status in ('sold', 'removed') and not app.is_admin() then
    raise exception 'listing_not_editable' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger listings_before_edit
  before update of category_id, title, description, price_cents, condition, location_text, latitude, longitude
  on public.listings
  for each row execute function app.listing_before_edit();

create or replace function app.listing_price_line()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.messages (conversation_id, sender_id, body, kind, meta)
  select c.id, new.seller_id,
         'Price changed from ' || app.format_cents(old.price_cents) || ' to ' || app.format_cents(new.price_cents),
         'system',
         jsonb_build_object('listing_id', new.id, 'price_cents', new.price_cents, 'previous_cents', old.price_cents)
  from public.conversations c
  where c.listing_id = new.id
    and c.buyer_id is not null
    and not app.is_block_between(c.buyer_id, new.seller_id)
    and not exists (
      select 1 from public.messages m
      where m.conversation_id = c.id and m.kind = 'system' and m.meta ? 'previous_cents'
        and m.created_at > now() - interval '10 minutes'
    );
  return null;
end;
$$;

create trigger listings_price_line
  after update of price_cents on public.listings
  for each row
  when (old.price_cents is distinct from new.price_cents and new.status in ('active', 'pending'))
  execute function app.listing_price_line();

revoke execute on function app.listing_before_edit(), app.listing_price_line() from public, anon, authenticated;
