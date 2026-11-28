-- Account deletion that deletes the account's data (docs/account-deletion-design.md).
-- The delete-account edge function removes files first, then calls erase_account_service().

-- Core: everything in one transaction. Not in an exposed schema.
create or replace function app.erase_account(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  g record;
  v_heir uuid;
begin
  if p_user is null then
    raise exception 'missing_user' using errcode = '22023';
  end if;

  -- Groups: delete the ones they'd leave empty; elsewhere make sure an admin remains.
  for g in select gm.group_id, gm.role from public.group_members gm where gm.user_id = p_user loop
    perform 1 from public.groups where id = g.group_id for update;
    if not exists (select 1 from public.group_members where group_id = g.group_id and user_id <> p_user) then
      delete from public.groups where id = g.group_id;
    elsif g.role = 'admin' and not exists (
      select 1 from public.group_members where group_id = g.group_id and user_id <> p_user and role = 'admin'
    ) then
      select user_id into v_heir from public.group_members
      where group_id = g.group_id and user_id <> p_user
      order by (role = 'manager') desc, joined_at asc
      limit 1;
      update public.group_members set role = 'admin' where group_id = g.group_id and user_id = v_heir;
    end if;
  end loop;

  -- A group they created that nobody else is in (they'd already left it) goes too.
  delete from public.groups grp
  where grp.created_by = p_user
    and not exists (select 1 from public.group_members gm where gm.group_id = grp.id and gm.user_id <> p_user);

  -- Not-null "created by" columns pass to an admin of the group (any member if none).
  update public.groups grp set created_by = (
    select gm.user_id from public.group_members gm
    where gm.group_id = grp.id and gm.user_id <> p_user
    order by (gm.role = 'admin') desc, gm.joined_at asc
    limit 1
  )
  where grp.created_by = p_user;

  update public.events e set created_by = (select created_by from public.groups where id = e.group_id)
  where e.created_by = p_user;

  delete from public.messages where sender_id = p_user;
  delete from public.message_reports where reporter_id = p_user;
  update public.message_reports set resolved_by = null where resolved_by = p_user;
  delete from public.listings where seller_id = p_user;
  update public.promo_codes set created_by = null where created_by = p_user;

  -- Cascades everything else that references the profile.
  delete from public.profiles where id = p_user;
  delete from auth.users where id = p_user;
end;
$$;

-- Service-role entry point for the edge function. The role check stands even if a grant slips.
create or replace function public.erase_account_service(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform app.erase_account(p_user);
end;
$$;

-- Storage objects tied to the account by database rows (folders are listed by the edge function).
create or replace function public.account_file_paths(p_user uuid)
returns table (bucket text, path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select 'chat-images'::text, m.meta ->> 'path'
    from public.messages m
    where m.sender_id = p_user and m.kind = 'image' and coalesce(m.meta ->> 'path', '') <> ''
    union all
    select 'group-files'::text, f.storage_path
    from public.group_files f
    where f.uploaded_by = p_user
    union all
    select 'listing-images'::text, i.storage_path
    from public.listing_images i join public.listings l on l.id = i.listing_id
    where l.seller_id = p_user
    union all
    -- Files of groups that will be deleted with them (they're the only member).
    select 'group-files'::text, f.storage_path
    from public.group_files f
    where f.group_id in (
      select gm.group_id from public.group_members gm
      where gm.user_id = p_user
        and not exists (select 1 from public.group_members o where o.group_id = gm.group_id and o.user_id <> p_user)
    )
    union all
    select 'group-covers'::text, substring(grp.cover_image_url from '/group-covers/(.+)$')
    from public.groups grp
    where grp.cover_image_url is not null
      and grp.id in (
        select gm.group_id from public.group_members gm
        where gm.user_id = p_user
          and not exists (select 1 from public.group_members o where o.group_id = gm.group_id and o.user_id <> p_user)
      );
end;
$$;

-- Older app builds call this directly. Same database erase for the caller; their files stay behind.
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
  perform app.erase_account(v_user);
end;
$$;
