-- Moderation (docs/moderation-design.md, section 1): posting requires the current terms.
-- Applied after the app update with the terms screen, so nobody is locked out without a way to accept.

-- Every content insert already runs this trigger; it now also requires the current terms.
-- Requests without a user (cron jobs) are unaffected.
create or replace function app.assert_not_banned()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := app.current_user_id();
begin
  if exists (select 1 from public.profiles where id = v_uid and banned_at is not null) then
    raise exception 'account_banned' using errcode = '42501';
  end if;
  if v_uid is not null and not exists (
    select 1 from public.user_terms where user_id = v_uid and version >= app.current_terms_version()
  ) then
    raise exception 'terms_not_accepted' using errcode = 'P0021';
  end if;
  return coalesce(new, old);
end;
$$;

-- Only signed-in members record acceptance (the function also refuses anonymous callers).
revoke execute on function public.accept_terms(int) from public, anon;
