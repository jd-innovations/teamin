-- Leaving groups, removing members, making admins (docs/membership-design.md).
--
-- Every membership change goes through the three functions below. The next migration
-- (20260927000002) revokes direct UPDATE/DELETE on group_members from clients.

-- Leave a group. The last admin can't leave while others remain (P0011: make someone else admin
-- first). The last member can't leave either (P0012): the app offers to delete the group instead.
create function public.leave_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := app.current_user_id();
  v_role public.group_role;
  v_others int;
  v_other_admins int;
begin
  -- Serialize membership changes per group, so two admins can't both leave at once.
  perform 1 from public.groups where id = p_group for update;

  select role into v_role from public.group_members where group_id = p_group and user_id = v_user;
  if not found then
    raise exception 'not_member' using errcode = 'P0002';
  end if;

  select count(*), count(*) filter (where role = 'admin')
    into v_others, v_other_admins
  from public.group_members where group_id = p_group and user_id <> v_user;

  if v_others = 0 then
    raise exception 'last_member' using errcode = 'P0012';
  end if;
  if v_role = 'admin' and v_other_admins = 0 then
    raise exception 'last_admin' using errcode = 'P0011';
  end if;

  delete from public.group_members where group_id = p_group and user_id = v_user;
end;
$$;

-- Group admins: take a member or co-manager out of the group. Admins can't be removed, and an
-- admin removes themselves with leave_group.
create function public.remove_group_member(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.group_role;
begin
  if not app.is_group_admin(p_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_user = app.current_user_id() then
    raise exception 'use_leave_group' using errcode = '42501';
  end if;

  perform 1 from public.groups where id = p_group for update;
  select role into v_role from public.group_members where group_id = p_group and user_id = p_user;
  if not found then
    raise exception 'not_member' using errcode = 'P0002';
  end if;
  if v_role = 'admin' then
    raise exception 'cannot_remove_admin' using errcode = '42501';
  end if;

  delete from public.group_members where group_id = p_group and user_id = p_user;
end;
$$;

-- Group admins: make a member or co-manager a member, co-manager or admin. Admins' roles don't
-- change here (no demoting other admins); an admin who wants out uses leave_group.
create function public.set_group_member_role(p_group uuid, p_user uuid, p_role public.group_role)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.group_role;
begin
  if not app.is_group_admin(p_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform 1 from public.groups where id = p_group for update;
  select role into v_role from public.group_members where group_id = p_group and user_id = p_user;
  if not found then
    raise exception 'not_member' using errcode = 'P0002';
  end if;
  if v_role = 'admin' then
    raise exception 'cannot_change_admin' using errcode = '42501';
  end if;

  update public.group_members set role = p_role where group_id = p_group and user_id = p_user;
end;
$$;

revoke execute on function public.leave_group(uuid) from public, anon;
revoke execute on function public.remove_group_member(uuid, uuid) from public, anon;
revoke execute on function public.set_group_member_role(uuid, uuid, public.group_role) from public, anon;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.set_group_member_role(uuid, uuid, public.group_role) to authenticated;
