-- Return expires_at from redeem_promo_code so the client can show it without a refetch.
drop function public.redeem_promo_code(text);

create or replace function public.redeem_promo_code(p_code text)
returns table (
  redemption_id uuid,
  code text,
  title text,
  description text,
  discount_text text,
  partner_name text,
  redeemed_at timestamptz,
  expires_at timestamptz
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

  return query select v_row.id, v_code.code, v_code.title, v_code.description, v_code.discount_text, v_code.partner_name, v_row.redeemed_at, v_code.expires_at;
end;
$$;

grant execute on function public.redeem_promo_code(text) to anon, authenticated;
