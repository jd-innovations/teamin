-- Wallet partner shop (docs/wallet-shop-design.md).
--
-- 1. promo_codes gains shop_url (the partner's affiliate link, https only), checkout_code (what members type at the
--    partner's checkout) and commission_note (admins only). Admins write them through the existing admin policies.
-- 2. promo_shop_taps counts "Shop" taps per code, with no record of who tapped. Written only by
--    promo_shop_target_service(), which the public `go` edge function calls; admins read the counts.
-- 3. my_wallet(): the member's redeemed codes with only the fields a member may see. It replaces reading the
--    wallet_entries view, which returned nothing for members: the view runs with the member's rights and only admins
--    can read promo_codes. The shop link itself never reaches the app; the card links to /go/<code id>.
-- 4. admin_promo_code_stats gains the shop fields and the tap count.

-- 1. Columns ------------------------------------------------------------------------------------------------------

alter table public.promo_codes
  add column shop_url text,
  add column checkout_code text,
  add column commission_note text not null default '';

alter table public.promo_codes
  add constraint promo_codes_shop_url_check check (
    shop_url is null
    or (char_length(shop_url) <= 2000 and shop_url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]+)?([/?#][^\s]*)?$')
  ),
  add constraint promo_codes_checkout_code_check check (checkout_code is null or checkout_code ~ '^[A-Za-z0-9_-]{2,40}$'),
  add constraint promo_codes_commission_note_check check (char_length(commission_note) <= 300);

-- 2. Taps ---------------------------------------------------------------------------------------------------------

create table public.promo_shop_taps (
  id bigint generated always as identity primary key,
  code_id uuid not null references public.promo_codes (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index promo_shop_taps_code_idx on public.promo_shop_taps (code_id, created_at desc);

alter table public.promo_shop_taps enable row level security;
create policy "admins read shop taps" on public.promo_shop_taps for select using (app.is_admin());
-- No write policies: only the service function below inserts.

-- Returns the shop link for a live code and counts the tap. At most 300 taps a minute are counted per code, so a
-- script can't inflate the numbers without limit; the redirect still works past that.
create or replace function public.promo_shop_target_service(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
begin
  select c.shop_url into v_url
    from public.promo_codes c
   where c.id = p_id
     and c.active
     and c.starts_at <= now()
     and (c.expires_at is null or c.expires_at > now())
     and c.shop_url is not null;
  if v_url is null then
    return null;
  end if;
  if (select count(*) from public.promo_shop_taps t where t.code_id = p_id and t.created_at > now() - interval '1 minute') < 300 then
    insert into public.promo_shop_taps (code_id) values (p_id);
  end if;
  return v_url;
end;
$$;

revoke execute on function public.promo_shop_target_service(uuid) from public, anon, authenticated;
grant execute on function public.promo_shop_target_service(uuid) to service_role;

-- 3. The member's wallet ------------------------------------------------------------------------------------------

create or replace function public.my_wallet()
returns table (
  redemption_id uuid,
  redeemed_at timestamptz,
  code text,
  title text,
  description text,
  discount_text text,
  partner_name text,
  expires_at timestamptz,
  checkout_code text,
  shop_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.redeemed_at, c.code, c.title, c.description, c.discount_text, c.partner_name, c.expires_at,
         c.checkout_code,
         case when c.shop_url is not null then c.id end
    from public.wallet_redemptions r
    join public.promo_codes c on c.id = r.code_id
   where r.user_id = app.current_user_id()
   order by r.redeemed_at desc;
$$;

revoke execute on function public.my_wallet() from public, anon;
grant execute on function public.my_wallet() to authenticated;

-- 4. Admin stats --------------------------------------------------------------------------------------------------

create or replace view public.admin_promo_code_stats
with (security_invoker = true) as
select
  c.id,
  c.code,
  c.title,
  c.description,
  c.discount_text,
  c.partner_name,
  c.max_redemptions,
  c.starts_at,
  c.expires_at,
  c.active,
  c.created_by,
  c.created_at,
  (select count(*) from public.wallet_redemptions w where w.code_id = c.id) as redemption_count,
  c.shop_url,
  c.checkout_code,
  c.commission_note,
  (select count(*) from public.promo_shop_taps t where t.code_id = c.id) as shop_tap_count
from public.promo_codes c;
