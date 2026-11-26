-- The app is now called TeamIn. Display names can't claim to be staff under the new name either
-- ("TeamIn", "Team In", "TeamIn Support"); the old name stays reserved too. Otherwise identical to
-- app.profile_guard() from 20260917000016_member_profiles.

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

    if new.avatar_url is not null
       and (tg_op = 'INSERT' or new.avatar_url is distinct from old.avatar_url)
       and new.avatar_url !~ ('^https://kgdljbqjioigdrcminlq\.supabase\.co/storage/v1/object/public/avatars/'
                              || new.id::text || '/[A-Za-z0-9._-]+$') then
      raise exception 'invalid_avatar' using errcode = '22023';
    end if;

    if (tg_op = 'INSERT' or new.display_name is distinct from old.display_name)
       and new.display_name ~* '(\m(admin|administrator|moderator|mod team)\M|team\s*joined|\mteam\s*in\M)' then
      raise exception 'reserved_name' using errcode = '22023';
    end if;
  end if;

  new.display_name := btrim(new.display_name);
  return new;
end;
$$;

update public.promo_codes set partner_name = 'TeamIn' where partner_name = 'Team Joined';
