-- Group detail view: optional cover photo. Public-read bucket, uploads scoped
-- to admins of the group they're uploading for (mirrors avatars/listing-images).
alter table public.groups add column cover_image_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-covers', 'group-covers', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "group covers are publicly readable"
  on storage.objects for select
  using (bucket_id = 'group-covers');

create policy "group admins upload their group's cover"
  on storage.objects for insert
  with check (bucket_id = 'group-covers' and app.is_group_admin((storage.foldername(name))[1]::uuid));

create policy "group admins replace their group's cover"
  on storage.objects for update
  using (bucket_id = 'group-covers' and app.is_group_admin((storage.foldername(name))[1]::uuid));

create policy "group admins delete their group's cover"
  on storage.objects for delete
  using (bucket_id = 'group-covers' and app.is_group_admin((storage.foldername(name))[1]::uuid));

drop function public.join_group_by_code(text);

-- join_group_by_code returns a group row to the caller; extend it to include
-- the new column so newly-joined groups render a cover immediately.
create function public.join_group_by_code(p_code text)
returns table (
  id uuid,
  name text,
  sport text,
  description text,
  join_code text,
  created_by uuid,
  created_at timestamptz,
  cover_image_url text,
  already_member boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := app.current_user_id();
  v_group public.groups%rowtype;
  v_existing boolean;
begin
  select * into v_group
  from public.groups g
  where g.join_code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));

  if not found then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;

  select exists (
    select 1 from public.group_members m where m.group_id = v_group.id and m.user_id = v_user
  ) into v_existing;

  if not v_existing then
    insert into public.group_members (group_id, user_id, role)
    values (v_group.id, v_user, 'member');
  end if;

  return query
    select v_group.id, v_group.name, v_group.sport, v_group.description,
           v_group.join_code, v_group.created_by, v_group.created_at, v_group.cover_image_url, v_existing;
end;
$$;
