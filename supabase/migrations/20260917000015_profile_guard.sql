-- Profiles: close a privilege escalation and a ban-reason leak.
--
-- Before this, "users update their own profile" plus table-wide grants let any signed-in user
-- set their own role to 'admin' or clear their own ban, and anyone holding the publishable key
-- (signed in or not) could read every ban reason.
--
-- 1. Column grants: clients may write only display_name / avatar_url, plus the ban fields for
--    the admin dashboard's ban/unban (the guard below limits those to admins). role and
--    created_at are writable only from SQL or SECURITY DEFINER functions.
-- 2. app.profile_guard(): for client requests (anon / authenticated), non-admins can't change
--    role, ban fields, id or created_at, and their inserts are forced to a plain member row.
--    It also trims display_name, so a blank name fails the existing length check.
-- 3. Reads: signed-in only, and banned_reason is no longer readable by members. Admins read it
--    through admin_users, which now runs as its owner and still filters on app.is_admin().

revoke insert, update on public.profiles from anon, authenticated;
grant insert (id, display_name, avatar_url) on public.profiles to authenticated;
grant update (display_name, avatar_url, banned_at, banned_reason) on public.profiles to authenticated;

revoke select on public.profiles from anon, authenticated;
grant select (id, display_name, avatar_url, role, banned_at, created_at) on public.profiles to authenticated;

alter policy "profiles are readable by everyone" on public.profiles to authenticated;
alter policy "users update their own profile" on public.profiles to authenticated;
alter policy "users can create their own profile" on public.profiles to authenticated;

create or replace function app.profile_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.id is distinct from old.id then
    raise exception 'profile_field_not_editable' using errcode = '42501';
  end if;

  -- Only client requests are restricted: migrations, the dashboard and SECURITY DEFINER
  -- functions (sign-up trigger, delete_my_account) run as other roles.
  if current_user in ('anon', 'authenticated') and not app.is_admin() then
    if tg_op = 'INSERT' then
      new.role := 'member';
      new.banned_at := null;
      new.banned_reason := null;
      new.created_at := now();
    elsif new.role is distinct from old.role
       or new.banned_at is distinct from old.banned_at
       or new.banned_reason is distinct from old.banned_reason
       or new.created_at is distinct from old.created_at then
      raise exception 'profile_field_not_editable' using errcode = '42501';
    end if;
  end if;

  new.display_name := btrim(new.display_name);
  return new;
end;
$$;

revoke execute on function app.profile_guard() from public, anon, authenticated;

create trigger profiles_guard
  before insert or update on public.profiles
  for each row execute function app.profile_guard();

-- Admins read ban reasons here. The view keeps its app.is_admin() filter, so members get no rows.
alter view public.admin_users set (security_invoker = false);
revoke all on public.admin_users from anon;
