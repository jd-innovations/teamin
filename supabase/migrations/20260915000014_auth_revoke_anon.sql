-- With real auth in place, anonymous callers have no business invoking the
-- write RPCs. Revoking EXECUTE from anon also clears the security advisor
-- warnings about public SECURITY DEFINER functions.
revoke execute on function public.join_group_by_code(text) from anon;
revoke execute on function public.respond_to_event(uuid, public.event_response_choice, integer, text) from anon;
revoke execute on function public.get_or_create_direct_conversation(uuid) from anon;
revoke execute on function public.redeem_promo_code(text) from anon;
revoke execute on function app.generate_join_code() from anon;

-- Defensive: a null user inside a definer function should fail clearly, not
-- with a not-null violation on insert.
create or replace function app.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v uuid := auth.uid();
begin
  if v is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  return v;
end;
$$;

grant execute on function app.require_user() to authenticated;
