-- App Store requirement: users who can sign in must be able to delete their
-- account in-app. Deleting the auth user cascades to profiles and everything
-- keyed on it. Messages are soft-deleted first so conversations keep shape.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  update public.messages set deleted_at = now() where sender_id = v_user and deleted_at is null;
  update public.listings set status = 'removed' where seller_id = v_user and status = 'active';
  delete from auth.users where id = v_user;
end;
$$;

revoke execute on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
