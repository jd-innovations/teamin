-- Phase 6: wallet. Admin-issued promo/discount codes and a per-user redemption
-- ledger. Not a currency ledger: a redemption records that a code was applied.

create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{4,20}$'),
  title text not null check (char_length(title) between 2 and 80),
  description text not null default '' check (char_length(description) <= 500),
  -- Free text so codes can be "20% off", "$5 credit", "Free entry" without a money model.
  discount_text text not null check (char_length(discount_text) between 1 and 40),
  partner_name text not null default '' check (char_length(partner_name) <= 80),
  max_redemptions integer check (max_redemptions is null or max_redemptions >= 1),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.wallet_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.promo_codes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  unique (code_id, user_id)
);

create index wallet_redemptions_user_idx on public.wallet_redemptions(user_id, redeemed_at desc);

alter table public.promo_codes enable row level security;
alter table public.wallet_redemptions enable row level security;

-- Codes are not browsable; users only see a code after redeeming it (via the view).
-- Admin read/write policies arrive with the dashboard in Phase 6.5.
create policy "users see their own redemptions"
  on public.wallet_redemptions for select
  using (user_id = app.current_user_id());

-- Redeem: validates and inserts atomically; raises coded errors the client maps to copy.
create or replace function public.redeem_promo_code(p_code text)
returns table (
  redemption_id uuid,
  code text,
  title text,
  description text,
  discount_text text,
  partner_name text,
  redeemed_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := app.current_user_id();
  v_code public.promo_codes%rowtype;
  v_used integer;
  v_row public.wallet_redemptions%rowtype;
begin
  select * into v_code from public.promo_codes c
  where c.code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))
  for update;

  if not found or not v_code.active then
    raise exception 'code_not_found' using errcode = 'P0002';
  end if;
  if v_code.starts_at > now() then
    raise exception 'code_not_started' using errcode = 'P0003';
  end if;
  if v_code.expires_at is not null and v_code.expires_at < now() then
    raise exception 'code_expired' using errcode = 'P0004';
  end if;
  if exists (select 1 from public.wallet_redemptions r where r.code_id = v_code.id and r.user_id = v_user) then
    raise exception 'already_redeemed' using errcode = 'P0005';
  end if;
  if v_code.max_redemptions is not null then
    select count(*) into v_used from public.wallet_redemptions r where r.code_id = v_code.id;
    if v_used >= v_code.max_redemptions then
      raise exception 'code_exhausted' using errcode = 'P0006';
    end if;
  end if;

  insert into public.wallet_redemptions (code_id, user_id) values (v_code.id, v_user) returning * into v_row;

  return query select v_row.id, v_code.code, v_code.title, v_code.description, v_code.discount_text, v_code.partner_name, v_row.redeemed_at;
end;
$$;

grant execute on function public.redeem_promo_code(text) to anon, authenticated;

-- History view for the wallet screen; inherits wallet_redemptions policies.
create view public.wallet_entries
with (security_invoker = true)
as
  select r.id as redemption_id, r.user_id, r.redeemed_at,
         c.code, c.title, c.description, c.discount_text, c.partner_name, c.expires_at
  from public.wallet_redemptions r
  join public.promo_codes c on c.id = r.code_id;

-- Development codes (admin dashboard issues real ones in Phase 6.5).
insert into public.promo_codes (id, code, title, description, discount_text, partner_name, max_redemptions, expires_at) values
  ('50000000-0000-4000-8000-000000000001', 'WELCOME10', 'Welcome discount', '10% off your first order at partner stores.', '10% off', 'Team Joined', null, now() + interval '90 days'),
  ('50000000-0000-4000-8000-000000000002', 'CLEATS5', 'Cleat credit', '$5 credit toward any cleats.', '$5 credit', 'Riverside Sports', 100, now() + interval '30 days'),
  ('50000000-0000-4000-8000-000000000003', 'EXPIRED1', 'Old promotion', 'For testing the expired path.', '15% off', 'Test', null, now() - interval '1 day')
on conflict (id) do nothing;
